// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IERC20 {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
}

/// @title Cubs Turbo splitter
/// @notice Customers who pay for Turbo (a bigger computer for a few hours) send $CUBS here. Turbo can only be paid in
///         $CUBS. Whatever this contract holds is split by `split()`, which anyone can call: 50% to the dead address,
///         burned for good, and 50% to the Cubs wallet, which pays the server for the bigger computer.
/// @dev There is no owner, no admin function and no constructor argument. The token, both destinations and the shares
///      are constants in this source, so what the explorer shows is exactly what runs, and nobody can change them. The
///      only way $CUBS leaves this contract is `split()`. Tokens other than $CUBS cannot be recovered, and ETH cannot be
///      sent here at all.
contract CubsTurboSplitter {
    /// @notice $CUBS on Robinhood Chain.
    IERC20 public constant TOKEN = IERC20(0xF2883CC7F288d249Eb8D707592BF262bC823b67c);
    /// @notice The conventional burn address: tokens sent here can never move again.
    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;
    /// @notice The Cubs wallet, the address that deployed $CUBS.
    address public constant CUBS_WALLET = 0xF8Bcb13186e77d568eE94396767B460b5640e4fd;

    uint256 public constant BURN_BPS = 5000;
    /// @notice The Cubs wallet's share is whatever is left after the burn, so rounding never leaves dust behind.
    uint256 public constant CUBS_WALLET_BPS = 5000;

    event Split(address indexed caller, uint256 total, uint256 burned, uint256 toCubsWallet);

    error NothingToSplit();
    error TransferFailed(address to, uint256 amount);

    /// @notice Splits everything this contract holds. Anyone may call it; the outcome does not depend on who does.
    function split() external {
        uint256 total = TOKEN.balanceOf(address(this));
        if (total == 0) revert NothingToSplit();

        uint256 burned = (total * BURN_BPS) / 10_000;
        uint256 toCubsWallet = total - burned;

        emit Split(msg.sender, total, burned, toCubsWallet);

        _send(DEAD, burned);
        _send(CUBS_WALLET, toCubsWallet);
    }

    /// @dev Accepts tokens that return true and tokens that return nothing; anything else reverts the whole split.
    function _send(address to, uint256 amount) private {
        if (amount == 0) return;
        (bool ok, bytes memory data) = address(TOKEN).call(abi.encodeCall(IERC20.transfer, (to, amount)));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed(to, amount);
    }
}
