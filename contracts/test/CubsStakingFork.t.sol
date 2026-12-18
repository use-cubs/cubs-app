// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {CubsStaking} from "../src/CubsStaking.sol";

interface VmF {
    function prank(address) external;
    function envOr(string calldata, bool) external returns (bool);
}

interface IToken {
    function balanceOf(address) external view returns (uint256);
    function approve(address, uint256) external returns (bool);
}

/// Runs against a fork of Robinhood Chain (FORK=1 forge test --fork-url <rpc> --evm-version cancun; the token uses opcodes newer than paris), with the real $CUBS and a wallet that
/// really holds it. Skipped without FORK, so the normal run needs no network.
contract CubsStakingForkTest {
    VmF constant vm = VmF(address(uint160(uint256(keccak256("hevm cheat code")))));
    IToken constant CUBS = IToken(0xF2883CC7F288d249Eb8D707592BF262bC823b67c);
    /// The Cubs wallet, which holds $CUBS on mainnet.
    address constant HOLDER = 0xF8Bcb13186e77d568eE94396767B460b5640e4fd;

    function testRealTokenStakesAndComesBackWhole() public {
        if (!vm.envOr("FORK", false)) return;
        CubsStaking vault = new CubsStaking();
        uint256 before = CUBS.balanceOf(HOLDER);
        require(before >= 1000 ether, "holder has too little to test with");
        vm.prank(HOLDER);
        CUBS.approve(address(vault), 1000 ether);
        vm.prank(HOLDER);
        vault.stake(1000 ether, bytes32(uint256(1)));
        require(vault.staked(HOLDER) == 1000 ether, "the real token arrived short");
        require(CUBS.balanceOf(address(vault)) == 1000 ether, "vault holds the wrong amount");
        vm.prank(HOLDER);
        vault.unstake(400 ether);
        vm.prank(HOLDER);
        vault.unstake(600 ether);
        require(vault.staked(HOLDER) == 0 && vault.totalStaked() == 0, "stake left behind");
        require(CUBS.balanceOf(HOLDER) == before, "holder did not get everything back");
    }
}
