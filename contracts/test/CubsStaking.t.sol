// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {CubsStaking} from "../src/CubsStaking.sol";

interface VmS {
    function prank(address) external;
    function etch(address, bytes calldata) external;
    function expectRevert(bytes calldata) external;
    function expectRevert(bytes4) external;
    function assume(bool) external;
}

/// A plain ERC-20 with approvals, placed at the $CUBS address for the tests.
contract StakeToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

/// Keeps 1% of every transfer, to show that only what arrives is credited.
contract FeeToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount - amount / 100;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount - amount / 100;
        return true;
    }
}

/// Reports failure instead of reverting.
contract FalseStakeToken {
    mapping(address => uint256) public balanceOf;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address, uint256) external pure returns (bool) {
        return true;
    }

    function transfer(address, uint256) external pure returns (bool) {
        return false;
    }

    function transferFrom(address, address, uint256) external pure returns (bool) {
        return false;
    }
}

/// Calls back into the vault from transferFrom, to show the guard stops a second entry.
contract ReentrantToken {
    mapping(address => uint256) public balanceOf;
    CubsStaking public vault;

    function setVault(CubsStaking v) external {
        vault = v;
    }

    function approve(address, uint256) external pure returns (bool) {
        return true;
    }

    function transfer(address, uint256) external pure returns (bool) {
        return true;
    }

    function transferFrom(address, address, uint256) external returns (bool) {
        vault.stake(1, bytes32(0));
        return true;
    }
}

contract CubsStakingTest {
    VmS constant vm = VmS(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant CUBS = 0xF2883CC7F288d249Eb8D707592BF262bC823b67c;
    address constant ALICE = address(0xA11CE);
    address constant BOB = address(0xB0B);
    bytes32 constant ACCOUNT = bytes32(uint256(0xC0DE));

    CubsStaking vault;

    function setUp() public {
        vm.etch(CUBS, address(new StakeToken()).code);
        vault = new CubsStaking();
        StakeToken(CUBS).mint(ALICE, 1_000 ether);
        StakeToken(CUBS).mint(BOB, 1_000 ether);
        vm.prank(ALICE);
        StakeToken(CUBS).approve(address(vault), type(uint256).max);
        vm.prank(BOB);
        StakeToken(CUBS).approve(address(vault), type(uint256).max);
    }

    function _eq(uint256 a, uint256 b) internal pure {
        require(a == b, "not equal");
    }

    function testStakeMovesTokensAndCounts() public {
        vm.prank(ALICE);
        vault.stake(400 ether, ACCOUNT);
        _eq(vault.staked(ALICE), 400 ether);
        _eq(vault.totalStaked(), 400 ether);
        _eq(StakeToken(CUBS).balanceOf(address(vault)), 400 ether);
        _eq(StakeToken(CUBS).balanceOf(ALICE), 600 ether);
    }

    function testUnstakeAtOnceReturnsToTheSameWallet() public {
        vm.prank(ALICE);
        vault.stake(400 ether, ACCOUNT);
        vm.prank(ALICE);
        vault.unstake(150 ether);
        _eq(vault.staked(ALICE), 250 ether);
        _eq(vault.totalStaked(), 250 ether);
        _eq(StakeToken(CUBS).balanceOf(ALICE), 750 ether);
        vm.prank(ALICE);
        vault.unstake(250 ether);
        _eq(vault.staked(ALICE), 0);
        _eq(StakeToken(CUBS).balanceOf(ALICE), 1_000 ether);
        _eq(StakeToken(CUBS).balanceOf(address(vault)), 0);
    }

    function testNobodyCanTakeAnotherWalletsStake() public {
        vm.prank(ALICE);
        vault.stake(400 ether, ACCOUNT);
        vm.prank(BOB);
        vm.expectRevert(abi.encodeWithSelector(CubsStaking.MoreThanStaked.selector, 1 ether, 0));
        vault.unstake(1 ether);
        _eq(vault.staked(ALICE), 400 ether);
    }

    function testCannotUnstakeMoreThanStaked() public {
        vm.prank(ALICE);
        vault.stake(10 ether, ACCOUNT);
        vm.prank(ALICE);
        vm.expectRevert(abi.encodeWithSelector(CubsStaking.MoreThanStaked.selector, 11 ether, 10 ether));
        vault.unstake(11 ether);
    }

    function testZeroAmountsRevert() public {
        vm.prank(ALICE);
        vm.expectRevert(CubsStaking.ZeroAmount.selector);
        vault.stake(0, ACCOUNT);
        vm.prank(ALICE);
        vm.expectRevert(CubsStaking.ZeroAmount.selector);
        vault.unstake(0);
    }

    function testTwoWalletsAreKeptApart() public {
        vm.prank(ALICE);
        vault.stake(300 ether, ACCOUNT);
        vm.prank(BOB);
        vault.stake(200 ether, bytes32(0));
        _eq(vault.totalStaked(), 500 ether);
        vm.prank(BOB);
        vault.unstake(200 ether);
        _eq(vault.staked(ALICE), 300 ether);
        _eq(vault.totalStaked(), 300 ether);
        _eq(StakeToken(CUBS).balanceOf(BOB), 1_000 ether);
    }

    function testOnlyWhatArrivesIsCredited() public {
        vm.etch(CUBS, address(new FeeToken()).code);
        FeeToken(CUBS).mint(ALICE, 1_000 ether);
        vm.prank(ALICE);
        FeeToken(CUBS).approve(address(vault), type(uint256).max);
        vm.prank(ALICE);
        vault.stake(100 ether, ACCOUNT);
        _eq(vault.staked(ALICE), 99 ether);
        _eq(vault.totalStaked(), 99 ether);
    }

    function testATokenThatReportsFailureReverts() public {
        vm.etch(CUBS, address(new FalseStakeToken()).code);
        vm.prank(ALICE);
        vm.expectRevert(CubsStaking.TransferFailed.selector);
        vault.stake(1 ether, ACCOUNT);
    }

    function testLinkChangesNothingHeld() public {
        vm.prank(ALICE);
        vault.stake(5 ether, ACCOUNT);
        vm.prank(ALICE);
        vault.link(bytes32(uint256(0xBEEF)));
        _eq(vault.staked(ALICE), 5 ether);
        _eq(vault.totalStaked(), 5 ether);
    }

    function testASecondEntryIsRefused() public {
        vm.etch(CUBS, address(new ReentrantToken()).code);
        ReentrantToken(CUBS).setVault(vault);
        vm.prank(ALICE);
        vm.expectRevert(CubsStaking.TransferFailed.selector);
        vault.stake(1 ether, ACCOUNT);
    }

    function testFuzzStakeThenUnstakeEverything(uint256 a, uint256 b) public {
        a = a % (1_000 ether) + 1;
        b = b % (1_000 ether) + 1;
        vm.prank(ALICE);
        vault.stake(a, ACCOUNT);
        vm.prank(BOB);
        vault.stake(b, ACCOUNT);
        _eq(vault.totalStaked(), a + b);
        vm.prank(ALICE);
        vault.unstake(a);
        vm.prank(BOB);
        vault.unstake(b);
        _eq(vault.totalStaked(), 0);
        _eq(StakeToken(CUBS).balanceOf(ALICE), 1_000 ether);
        _eq(StakeToken(CUBS).balanceOf(BOB), 1_000 ether);
        _eq(StakeToken(CUBS).balanceOf(address(vault)), 0);
    }
}

/// Random stakes and unstakes from three wallets, driven by the invariant runner.
contract StakingHandler {
    VmS constant vm = VmS(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant CUBS = 0xF2883CC7F288d249Eb8D707592BF262bC823b67c;
    CubsStaking public vault;
    address[3] public wallets = [address(0x1001), address(0x1002), address(0x1003)];

    constructor(CubsStaking v) {
        vault = v;
        for (uint256 i; i < 3; i++) {
            StakeToken(CUBS).mint(wallets[i], 1_000_000 ether);
            vm.prank(wallets[i]);
            StakeToken(CUBS).approve(address(v), type(uint256).max);
        }
    }

    function stake(uint256 who, uint256 amount) external {
        address w = wallets[who % 3];
        uint256 have = StakeToken(CUBS).balanceOf(w);
        if (have == 0) return;
        amount = amount % have + 1;
        vm.prank(w);
        vault.stake(amount, bytes32(who));
    }

    function unstake(uint256 who, uint256 amount) external {
        address w = wallets[who % 3];
        uint256 s = vault.staked(w);
        if (s == 0) return;
        amount = amount % s + 1;
        vm.prank(w);
        vault.unstake(amount);
    }
}

contract CubsStakingInvariantTest {
    VmS constant vm = VmS(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant CUBS = 0xF2883CC7F288d249Eb8D707592BF262bC823b67c;
    CubsStaking vault;
    StakingHandler handler;

    function setUp() public {
        vm.etch(CUBS, address(new StakeToken()).code);
        vault = new CubsStaking();
        handler = new StakingHandler(vault);
    }

    function targetContracts() public view returns (address[] memory t) {
        t = new address[](1);
        t[0] = address(handler);
    }

    /// The total is always the sum of the wallets' stakes.
    function invariant_totalIsTheSumOfStakes() public view {
        uint256 sum;
        for (uint256 i; i < 3; i++) sum += vault.staked(handler.wallets(i));
        require(vault.totalStaked() == sum, "total != sum");
    }

    /// The vault always holds enough to pay every wallet back.
    function invariant_vaultCanPayEveryoneBack() public view {
        require(StakeToken(CUBS).balanceOf(address(vault)) >= vault.totalStaked(), "vault short");
    }

    /// No tokens are created or lost: wallets plus vault always hold what was minted.
    function invariant_nothingIsCreatedOrLost() public view {
        uint256 sum = StakeToken(CUBS).balanceOf(address(vault));
        for (uint256 i; i < 3; i++) sum += StakeToken(CUBS).balanceOf(handler.wallets(i));
        require(sum == 3_000_000 ether, "supply changed");
    }
}
