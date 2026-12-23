// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IPonsFeeEscrow {
    function balanceOf(address recipient) external view returns (uint256);
    function claim() external;
}

interface IPonsFactory {
    function transferCreatorFeeRecipient(address token, address newRecipient) external;
}

/// @title Cubs holder share
/// @notice Pons pays the creator's part of every $CUBS trading fee to this contract, in ETH. 75% goes straight on to the
///         Cubs wallet. 25% waits here for the people who hold $CUBS and is sent to their wallets once a day.
/// @dev Fixed in this source, so nobody can change them: both shares, the Cubs wallet, $CUBS and the two Pons contracts.
///
///      The Cubs wallet can do two things. `setPayer` names the wallet that sends the daily payouts. `returnFees` hands
///      the Pons fees to another address, which ends the sharing; the change shows on the chain at once.
///
///      The payer can send out the holders' ETH and nothing else. It works out who gets what from the chain's own
///      records, by the rule at usecubs.com/holders. This contract does not check that list: it emits an event for
///      every payment, so that anyone can.
///
///      ETH that reaches this contract any other way is split the same way. Tokens sent here cannot be recovered.
contract CubsHolderShare {
    /// @notice $CUBS on Robinhood Chain.
    address public constant TOKEN = 0xF2883CC7F288d249Eb8D707592BF262bC823b67c;
    /// @notice The Cubs wallet, the address that deployed $CUBS.
    address public constant CUBS_WALLET = 0xF8Bcb13186e77d568eE94396767B460b5640e4fd;
    /// @notice Where Pons keeps creator fees until their recipient claims them.
    IPonsFeeEscrow public constant ESCROW = IPonsFeeEscrow(0xBb7CfC31ce0f041D8C63C6A21d8C1076e29EE95C);
    /// @notice The Pons factory $CUBS was launched from. It records who receives the creator fees.
    IPonsFactory public constant FACTORY = IPonsFactory(0x134216dE473810945cD63d6c874e7a5c42E64ced);

    /// @notice The holders' share of the trading fees, in hundredths of a percent.
    uint256 public constant HOLDER_BPS = 2_500;
    /// @notice The most a batch may give back to the payer for network fees, as a share of what the batch paid out.
    uint256 public constant MAX_NETWORK_FEE_BPS = 500;
    /// @dev Enough for a wallet with smart-wallet features to accept ETH, too little for it to burn the batch's gas.
    uint256 private constant SEND_GAS = 30_000;

    /// @notice The wallet that sends the daily payouts.
    address public payer;
    /// @notice ETH that belongs to holders and has not been sent yet.
    uint256 public pot;
    /// @notice All the ETH holders have received.
    uint256 public totalPaid;
    /// @notice The number the next batch must carry, so a batch sent twice is paid once.
    uint256 public nextBatch;

    uint256 private locked = 1;

    event Collected(address indexed caller, uint256 toHolders, uint256 toCubsWallet);
    event Paid(uint256 indexed batch, address indexed holder, uint256 amount);
    event Skipped(uint256 indexed batch, address indexed holder, uint256 amount);
    event BatchPaid(uint256 indexed batch, uint256 paid, uint256 networkFee);
    event PayerChanged(address indexed payer);
    event FeesReturned(address indexed recipient);

    error NothingToCollect();
    error NotPayer();
    error NotCubs();
    error WrongBatch(uint256 expected);
    error BadList();
    error NetworkFeeTooHigh();
    error TransferFailed();
    error Reentered();

    modifier once() {
        if (locked != 1) revert Reentered();
        locked = 2;
        _;
        locked = 1;
    }

    modifier onlyCubs() {
        if (msg.sender != CUBS_WALLET) revert NotCubs();
        _;
    }

    constructor(address firstPayer) {
        payer = firstPayer;
        emit PayerChanged(firstPayer);
    }

    /// @notice Accepts the ETH the escrow pays out in `collect`.
    receive() external payable {}

    /// @notice Claims this contract's fees from Pons, sends 75% to the Cubs wallet and keeps 25% for holders. Anyone may
    ///         call it; the outcome does not depend on who does.
    function collect() external once returns (uint256 toHolders, uint256 toCubsWallet) {
        if (ESCROW.balanceOf(address(this)) != 0) ESCROW.claim();
        uint256 fresh = address(this).balance - pot;
        if (fresh == 0) revert NothingToCollect();

        toHolders = (fresh * HOLDER_BPS) / 10_000;
        toCubsWallet = fresh - toHolders;
        pot += toHolders;
        emit Collected(msg.sender, toHolders, toCubsWallet);
        _send(CUBS_WALLET, toCubsWallet);
    }

    /// @notice Sends one batch of the holders' ETH. A wallet that refuses the ETH is skipped and its share stays in the pot.
    /// @param batch Must be `nextBatch`. A batch that was already mined cannot be paid again.
    /// @param networkFee What the payer gets back for gas, out of the holders' share and never more than 5% of the batch.
    function pay(uint256 batch, address[] calldata holders, uint256[] calldata amounts, uint256 networkFee) external once {
        if (msg.sender != payer) revert NotPayer();
        if (batch != nextBatch) revert WrongBatch(nextBatch);
        uint256 count = holders.length;
        if (count == 0 || count != amounts.length) revert BadList();

        uint256 total;
        for (uint256 i = 0; i < count; i++) {
            total += amounts[i];
        }
        nextBatch = batch + 1;
        pot -= total + networkFee; // more than the pot holds reverts here

        uint256 skipped;
        for (uint256 i = 0; i < count; i++) {
            if (_trySend(holders[i], amounts[i])) {
                emit Paid(batch, holders[i], amounts[i]);
            } else {
                skipped += amounts[i];
                emit Skipped(batch, holders[i], amounts[i]);
            }
        }

        uint256 paid = total - skipped;
        if (networkFee * 10_000 > paid * MAX_NETWORK_FEE_BPS) revert NetworkFeeTooHigh();
        pot += skipped;
        totalPaid += paid;
        emit BatchPaid(batch, paid, networkFee);
        if (networkFee != 0) _send(msg.sender, networkFee);
    }

    /// @notice Names the wallet that sends the daily payouts.
    function setPayer(address newPayer) external onlyCubs {
        payer = newPayer;
        emit PayerChanged(newPayer);
    }

    /// @notice Hands the creator fees of $CUBS to `recipient`, which ends the sharing. What is already here stays split
    ///         as above, and the pot can still be paid out.
    function returnFees(address recipient) external onlyCubs {
        emit FeesReturned(recipient);
        FACTORY.transferCreatorFeeRecipient(TOKEN, recipient);
    }

    function _send(address to, uint256 amount) private {
        (bool ok, ) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    /// @dev Reads nothing back, so a wallet cannot make the batch pay to copy a large answer.
    function _trySend(address to, uint256 amount) private returns (bool ok) {
        assembly ("memory-safe") {
            ok := call(SEND_GAS, to, amount, 0, 0, 0, 0)
        }
    }
}
