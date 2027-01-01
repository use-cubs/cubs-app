// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IERC20 {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
}

interface ICubsHolderShare {
    function payer() external view returns (address);
}

struct PoolKey {
    address currency0;
    address currency1;
    uint24 fee;
    int24 tickSpacing;
    address hooks;
}

struct SwapParams {
    bool zeroForOne;
    int256 amountSpecified;
    uint160 sqrtPriceLimitX96;
}

interface IPoolManager {
    function unlock(bytes calldata data) external returns (bytes memory);
    function swap(PoolKey calldata key, SwapParams calldata params, bytes calldata hookData) external returns (int256 delta);
    function settle() external payable returns (uint256 paid);
    function take(address currency, address to, uint256 amount) external;
}

/// @title Cubs holder payout
/// @notice The holders' 25% of the $CUBS trading fees arrives here in ETH from the Cubs holder share contract. `buy` turns
///         it into $CUBS in the same pool everyone trades in, and `pay` sends that to the people who hold $CUBS.
/// @dev Nobody owns this contract. ETH can leave it only into the $CUBS pool, and $CUBS only through `pay`.
///
///      Both can be called by one wallet, the payer. It is the one named in the holder share contract, so the Cubs wallet
///      replaces it there for both contracts at once. The payer works out who gets what from the chain's own records, by
///      the rule at usecubs.com/holders. This contract does not check that list: every payment is a $CUBS transfer from
///      this address, so that anyone can.
///
///      ETH and $CUBS sent here by anyone go out to holders with the next payout. Other tokens cannot be recovered.
contract CubsHolderPayout {
    /// @notice $CUBS on Robinhood Chain.
    IERC20 public constant TOKEN = IERC20(0xF2883CC7F288d249Eb8D707592BF262bC823b67c);
    /// @notice The contract that splits the trading fees and names the payer.
    ICubsHolderShare public constant SHARE = ICubsHolderShare(0xCC2D799426eb6bC40B539F69Ea6C7c8e00C5481e);
    /// @notice Uniswap v4 on Robinhood Chain, which holds the $CUBS pool.
    IPoolManager public constant MANAGER = IPoolManager(0x8366a39CC670B4001A1121B8F6A443A643e40951);
    /// @notice The Pons contract that takes the trading fee in that pool. It is part of what identifies the pool.
    address public constant POOL_HOOK = 0xB496109611aAFb4F4B3792fff19F7bc80e5D65Cc;
    /// @dev The lowest price a swap may end at: none. `buy` is held to a smallest amount of $CUBS instead.
    uint160 private constant NO_PRICE_LIMIT = 4295128740;

    /// @notice The number the next batch must carry, so a batch sent twice is paid once.
    uint256 public nextBatch;
    /// @notice All the ETH that has bought $CUBS here.
    uint256 public totalSpent;
    /// @notice All the $CUBS holders have received.
    uint256 public totalPaid;

    uint256 private locked = 1;

    event Bought(uint256 spent, uint256 bought);
    event BatchPaid(uint256 indexed batch, uint256 paid);

    error NotPayer();
    error NotPool();
    error NothingToSpend();
    error TooLittle(uint256 bought);
    error WrongBatch(uint256 expected);
    error BadList();
    error TransferFailed();
    error Reentered();

    modifier onlyPayer() {
        if (msg.sender != SHARE.payer()) revert NotPayer();
        if (locked != 1) revert Reentered();
        locked = 2;
        _;
        locked = 1;
    }

    /// @notice Accepts the holders' ETH.
    receive() external payable {}

    /// @notice Swaps all the ETH here for $CUBS.
    /// @param least Reverts when the pool gives less $CUBS than this.
    function buy(uint256 least) external onlyPayer returns (uint256 spent, uint256 bought) {
        uint256 eth = address(this).balance;
        if (eth == 0) revert NothingToSpend();
        uint256 cubs = TOKEN.balanceOf(address(this));
        MANAGER.unlock(abi.encode(eth));
        spent = eth - address(this).balance;
        bought = TOKEN.balanceOf(address(this)) - cubs;
        if (bought < least) revert TooLittle(bought);
        totalSpent += spent;
        emit Bought(spent, bought);
    }

    /// @notice The pool calls this in the middle of `buy`: swap the ETH, pay it in, take the $CUBS.
    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != address(MANAGER)) revert NotPool();
        PoolKey memory pool = PoolKey(address(0), address(TOKEN), 0, 200, POOL_HOOK);
        int256 delta = MANAGER.swap(pool, SwapParams(true, -int256(abi.decode(data, (uint256))), NO_PRICE_LIMIT), "");
        /* The upper half is the ETH this contract owes, below zero; the lower half is the $CUBS it is owed. */
        MANAGER.settle{value: uint256(-int256(int128(delta >> 128)))}();
        MANAGER.take(address(TOKEN), address(this), uint256(int256(int128(delta))));
        return "";
    }

    /// @notice Sends one batch of $CUBS to holders.
    /// @param batch Must be `nextBatch`. A batch that was already mined cannot be paid again.
    function pay(uint256 batch, address[] calldata holders, uint256[] calldata amounts) external onlyPayer {
        if (batch != nextBatch) revert WrongBatch(nextBatch);
        uint256 count = holders.length;
        if (count == 0 || count != amounts.length) revert BadList();
        nextBatch = batch + 1;

        uint256 paid;
        for (uint256 i = 0; i < count; i++) {
            paid += amounts[i];
            if (!TOKEN.transfer(holders[i], amounts[i])) revert TransferFailed();
        }
        totalPaid += paid;
        emit BatchPaid(batch, paid);
    }
}
