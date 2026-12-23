// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {CubsHolderShare} from "../src/CubsHolderShare.sol";

interface VmHF {
    function prank(address) external;
    function deal(address, uint256) external;
    function envOr(string calldata, bool) external returns (bool);
    function expectRevert() external;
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
    function swap(PoolKey calldata key, SwapParams calldata params, bytes calldata hookData) external returns (int256);
    function settle() external payable returns (uint256);
    function take(address currency, address to, uint256 amount) external;
}

interface IRealEscrow {
    function balanceOf(address) external view returns (uint256);
    function claim() external;
}

interface IRealFactory {
    function transferCreatorFeeRecipient(address token, address newRecipient) external;
}

interface IRealHook {
    function feeSweepOperator() external view returns (address);
    function pendingFees(bytes32 poolId, address currency) external view returns (uint256);
    function pendingCreatorTax(bytes32 poolId, address currency) external view returns (uint256);
    function sweepPoolFees(bytes32 poolId, uint256 minBuybackTokensOut) external;
}

/// Buys $CUBS with ETH in the real pool, the way a router does.
contract Buyer {
    IPoolManager constant MANAGER = IPoolManager(0x8366a39CC670B4001A1121B8F6A443A643e40951);
    address constant CUBS = 0xF2883CC7F288d249Eb8D707592BF262bC823b67c;
    address constant HOOK = 0xB496109611aAFb4F4B3792fff19F7bc80e5D65Cc;

    function buy() external payable {
        MANAGER.unlock(abi.encode(msg.value));
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        uint256 amount = abi.decode(data, (uint256));
        PoolKey memory key = PoolKey(address(0), CUBS, 0, 200, HOOK);
        int256 delta = MANAGER.swap(key, SwapParams(true, -int256(amount), 4295128740), "");
        MANAGER.settle{value: uint256(uint128(-int128(delta >> 128)))}();
        MANAGER.take(CUBS, address(this), uint256(uint128(int128(delta))));
        return "";
    }
}

/// Runs against a fork of Robinhood Chain, with the real Pons factory, hook and escrow and the real $CUBS pool:
///   FORK=1 forge test --match-contract Fork --fork-url <rpc> --evm-version cancun
/// Skipped without FORK, so the normal run needs no network.
contract CubsHolderShareForkTest {
    VmHF constant vm = VmHF(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant CUBS_WALLET = 0xF8Bcb13186e77d568eE94396767B460b5640e4fd;
    address constant CUBS = 0xF2883CC7F288d249Eb8D707592BF262bC823b67c;
    address constant PAYER = address(0xBA1E);
    IRealEscrow constant ESCROW = IRealEscrow(0xBb7CfC31ce0f041D8C63C6A21d8C1076e29EE95C);
    IRealFactory constant FACTORY = IRealFactory(0x134216dE473810945cD63d6c874e7a5c42E64ced);
    IRealHook constant HOOK = IRealHook(0xB496109611aAFb4F4B3792fff19F7bc80e5D65Cc);
    bytes32 constant POOL = 0x5959f5265836bed3b3fb9105e785a00e8cf619e44f228e1f35392c149b3f13eb;

    /// Buys 1 ETH of $CUBS and has Pons sweep the fee. Returns the creator's part, worked out from what was waiting.
    function _tradeAndSweep(Buyer buyer) private returns (uint256 creatorPart) {
        buyer.buy{value: 1 ether}();
        uint256 fee = HOOK.pendingFees(POOL, address(0));
        uint256 tax = HOOK.pendingCreatorTax(POOL, address(0));
        creatorPart = fee - (fee * 3_000) / 10_000 + tax;
        address operator = HOOK.feeSweepOperator();
        vm.prank(operator);
        HOOK.sweepPoolFees(POOL, 0);
    }

    function testTheWholePathOnTheRealContracts() public {
        if (!vm.envOr("FORK", false)) return;
        vm.deal(address(this), 10 ether);
        Buyer buyer = new Buyer();
        CubsHolderShare share = new CubsHolderShare(PAYER);

        /* The switch the owner signs. Fees credited before it stay with the Cubs wallet. */
        uint256 before = ESCROW.balanceOf(CUBS_WALLET);
        vm.prank(CUBS_WALLET);
        FACTORY.transferCreatorFeeRecipient(CUBS, address(share));

        uint256 expected = _tradeAndSweep(buyer);
        require(expected >= 0.026 ether, "a 1 ETH trade should bring about 0.027 ETH");
        require(ESCROW.balanceOf(address(share)) == expected, "the creator's part did not reach the contract");
        require(ESCROW.balanceOf(CUBS_WALLET) == before, "the old balance moved");

        /* The real escrow pays this contract, and the split is exact. */
        uint256 wallet = CUBS_WALLET.balance;
        (uint256 toHolders, uint256 toCubs) = share.collect();
        require(toHolders == expected / 4 && toHolders + toCubs == expected, "split");
        require(CUBS_WALLET.balance == wallet + toCubs && address(share).balance == toHolders, "money");

        /* A payout to two addresses that hold nothing on this chain, so what arrives is only this. */
        address[] memory who = new address[](2);
        uint256[] memory much = new uint256[](2);
        (who[0], who[1]) = (address(uint160(uint256(keccak256("cubs holder a")))), address(uint160(uint256(keccak256("cubs holder b")))));
        (much[0], much[1]) = (toHolders / 2, toHolders / 3);
        vm.prank(PAYER);
        share.pay(0, who, much, 0);
        require(who[0].balance == much[0] && who[1].balance == much[1], "holders");

        /* The old balance is still the Cubs wallet's to claim. */
        if (before != 0) {
            wallet = CUBS_WALLET.balance;
            vm.prank(CUBS_WALLET);
            ESCROW.claim();
            require(CUBS_WALLET.balance == wallet + before, "old balance");
        }

        /* Nobody else can move the fees, and the Cubs wallet can take them back. */
        vm.prank(CUBS_WALLET);
        vm.expectRevert();
        FACTORY.transferCreatorFeeRecipient(CUBS, CUBS_WALLET);
        vm.prank(CUBS_WALLET);
        share.returnFees(CUBS_WALLET);
        expected = _tradeAndSweep(buyer);
        require(ESCROW.balanceOf(CUBS_WALLET) == expected && ESCROW.balanceOf(address(share)) == 0, "fees did not go back");
    }

    receive() external payable {}
}
