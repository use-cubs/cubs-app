// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {CubsHolderPayout} from "../src/CubsHolderPayout.sol";

interface VmPF {
    function prank(address) external;
    function deal(address, uint256) external;
    function envOr(string calldata, bool) external returns (bool);
}

interface IRealShare {
    function payer() external view returns (address);
    function pot() external view returns (uint256);
    function nextBatch() external view returns (uint256);
    function collect() external returns (uint256, uint256);
    function pay(uint256 batch, address[] calldata holders, uint256[] calldata amounts, uint256 networkFee) external;
}

interface IRealCubs {
    function balanceOf(address) external view returns (uint256);
}

interface IRealEscrow {
    function balanceOf(address) external view returns (uint256);
}

/// Runs against a fork of Robinhood Chain, with the live holder share contract and the real $CUBS pool:
///   FORK=1 forge test --match-contract PayoutFork --fork-url <rpc> --evm-version cancun -vv
/// Skipped without FORK, so the normal run needs no network.
contract CubsHolderPayoutForkTest {
    VmPF constant vm = VmPF(address(uint160(uint256(keccak256("hevm cheat code")))));
    IRealShare constant SHARE = IRealShare(0xCC2D799426eb6bC40B539F69Ea6C7c8e00C5481e);
    IRealCubs constant CUBS = IRealCubs(0xF2883CC7F288d249Eb8D707592BF262bC823b67c);
    IRealEscrow constant ESCROW = IRealEscrow(0xBb7CfC31ce0f041D8C63C6A21d8C1076e29EE95C);
    address constant CUBS_WALLET = 0xF8Bcb13186e77d568eE94396767B460b5640e4fd;

    CubsHolderPayout private payout;
    address private payer;

    event Measured(string what, uint256 value);

    function testFromTradingFeesToHolders() public {
        if (!vm.envOr("FORK", false)) return;
        payout = new CubsHolderPayout();
        payer = SHARE.payer();
        _feesReachThePayoutContract();

        uint256 pot = address(payout).balance;
        uint256 bought = _buy();
        require(payout.totalSpent() == pot && address(payout).balance == 0, "not all the ETH was spent");
        /* 150 wallets that have never held $CUBS, which is the most a payment can cost. */
        _pay(0, bought / 150, "gas for 150 payments to new wallets");
        require(payout.totalPaid() == (bought / 150) * 150, "books");

        /* The same wallets again, the way most payouts look. */
        vm.deal(address(payout), 0.01 ether);
        _pay(1, _buy() / 150, "gas for 150 payments to holders");
    }

    function _feesReachThePayoutContract() private {
        /* Something to share, whatever the day on the fork: ETH sent to the live contract is split like the fees are. */
        vm.deal(address(this), 1 ether);
        (bool ok, ) = address(SHARE).call{value: 0.04 ether}("");
        require(ok, "the share contract refused ETH");
        uint256 waiting = ESCROW.balanceOf(address(SHARE));
        uint256 wallet = CUBS_WALLET.balance;
        (uint256 toHolders, uint256 toCubs) = SHARE.collect();
        require(toHolders == (0.04 ether + waiting) / 4 && CUBS_WALLET.balance == wallet + toCubs, "the Cubs wallet still gets its 75% in ETH");

        /* The live contract hands the holders' ETH on, with what it lets a payment to one wallet use in gas. */
        uint256 pot = SHARE.pot();
        address[] memory one = new address[](1);
        uint256[] memory all = new uint256[](1);
        (one[0], all[0]) = (address(payout), pot);
        uint256 batch = SHARE.nextBatch();
        vm.prank(payer);
        SHARE.pay(batch, one, all, 0);
        require(address(payout).balance == pot && SHARE.pot() == 0, "the ETH did not arrive");
    }

    /// In the real pool, with its real fee.
    function _buy() private returns (uint256 bought) {
        uint256 had = CUBS.balanceOf(address(payout));
        uint256 spent;
        uint256 before = gasleft();
        vm.prank(payer);
        (spent, bought) = payout.buy(1);
        emit Measured("gas to buy", before - gasleft());
        emit Measured("ETH spent", spent);
        emit Measured("$CUBS bought", bought);
        require(bought > 0 && CUBS.balanceOf(address(payout)) == had + bought, "the $CUBS did not arrive");
    }

    function _pay(uint256 batch, uint256 each, string memory what) private {
        address[] memory who = new address[](150);
        uint256[] memory much = new uint256[](150);
        for (uint256 i = 0; i < 150; i++) {
            (who[i], much[i]) = (address(uint160(uint256(keccak256(abi.encode("cubs holder", i))))), each);
        }
        uint256 had = CUBS.balanceOf(who[149]);
        uint256 before = gasleft();
        vm.prank(payer);
        payout.pay(batch, who, much);
        emit Measured(what, before - gasleft());
        require(CUBS.balanceOf(who[149]) == had + each, "a holder got something else");
    }

    receive() external payable {}
}
