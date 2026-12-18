// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IERC20Staking {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @title Cubs staking
/// @notice Holders lock $CUBS here and can take it back at any time, all of it or part of it, with no waiting period.
///         Cubs reads the events this contract emits and pays a daily share of Cubs credit to the account each wallet
///         is linked to. The credit is worked out off-chain; this contract only holds the tokens and records who
///         staked how much.
/// @dev There is no owner, no admin function, no pause and no constructor argument. The token is a constant in this
///      source. A wallet's $CUBS leaves this contract only through `unstake`, called by that wallet, and only to that
///      wallet. $CUBS sent here by a plain transfer, without `stake`, belongs to nobody and stays here for good.
contract CubsStaking {
    /// @notice $CUBS on Robinhood Chain.
    IERC20Staking public constant TOKEN = IERC20Staking(0xF2883CC7F288d249Eb8D707592BF262bC823b67c);

    /// @notice How much each wallet has staked.
    mapping(address => uint256) public staked;
    /// @notice The sum of every wallet's stake.
    uint256 public totalStaked;

    uint256 private locked = 1;

    event Staked(address indexed wallet, bytes32 indexed account, uint256 amount, uint256 balance);
    event Unstaked(address indexed wallet, uint256 amount, uint256 balance);
    event Linked(address indexed wallet, bytes32 indexed account);

    error ZeroAmount();
    error MoreThanStaked(uint256 requested, uint256 staked);
    error TransferFailed();
    error Reentered();

    modifier once() {
        if (locked != 1) revert Reentered();
        locked = 2;
        _;
        locked = 1;
    }

    /// @notice Stake `amount` $CUBS (approve this contract first) and link the wallet to a Cubs account.
    /// @param account The Cubs account code the wallet links to. Zero keeps whatever link the wallet already has.
    /// @dev Credits what actually arrived, so a token that took a fee on transfer could never be over-counted. Slither
    /// flags the balance read and the writes around the transfer as reentrancy; `once` blocks a second entry, and the
    /// balance has to be read on both sides of the transfer to measure what arrived.
    function stake(uint256 amount, bytes32 account) external once {
        if (amount == 0) revert ZeroAmount();
        uint256 before = TOKEN.balanceOf(address(this));
        _call(abi.encodeCall(IERC20Staking.transferFrom, (msg.sender, address(this), amount)));
        uint256 received = TOKEN.balanceOf(address(this)) - before;
        if (received == 0) revert ZeroAmount();
        uint256 balance = staked[msg.sender] + received;
        staked[msg.sender] = balance;
        totalStaked += received;
        emit Staked(msg.sender, account, received, balance);
    }

    /// @notice Take back `amount` of your own stake, at once, to your own wallet.
    function unstake(uint256 amount) external once {
        if (amount == 0) revert ZeroAmount();
        uint256 current = staked[msg.sender];
        if (amount > current) revert MoreThanStaked(amount, current);
        uint256 balance = current - amount;
        staked[msg.sender] = balance;
        totalStaked -= amount;
        emit Unstaked(msg.sender, amount, balance);
        _call(abi.encodeCall(IERC20Staking.transfer, (msg.sender, amount)));
    }

    /// @notice Link the wallet to a different Cubs account without staking more. Zero unlinks it.
    function link(bytes32 account) external {
        emit Linked(msg.sender, account);
    }

    /// @dev Accepts tokens that return true and tokens that return nothing; anything else reverts.
    function _call(bytes memory data) private {
        (bool ok, bytes memory ret) = address(TOKEN).call(data);
        if (!ok || (ret.length != 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
    }
}
