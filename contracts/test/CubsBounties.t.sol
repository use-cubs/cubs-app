// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {CubsBounties} from "../src/CubsBounties.sol";

interface VmB {
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function warp(uint256) external;
    function etch(address, bytes calldata) external;
    function expectRevert(bytes calldata) external;
    function expectRevert(bytes4) external;
    function expectRevert() external;
    function assume(bool) external;
    function envOr(string calldata, bool) external returns (bool);
}

/// A plain ERC-20 with approvals, placed at the $CUBS address for the tests.
contract BountyToken {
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

/// Keeps 1% of every transfer, to show that only what arrives is locked.
contract BountyFeeToken {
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

/// Calls back into the bounties contract from inside a transfer, to prove a second entry is refused.
contract ReenteringToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    bytes public callback;

    function setCallback(bytes calldata data) external {
        callback = data;
    }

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
        if (callback.length != 0) {
            (bool ok,) = msg.sender.call(callback);
            require(ok, "reentry refused");
        }
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

contract CubsBountiesTest {
    VmB constant vm = VmB(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant TOKEN = 0xF2883CC7F288d249Eb8D707592BF262bC823b67c;
    address constant DEAD = 0x000000000000000000000000000000000000dEaD;
    address constant CUBS = 0xF8Bcb13186e77d568eE94396767B460b5640e4fd;
    address constant POSTER = address(0xA11CE);
    address constant SOLVER = address(0xB0B);
    address constant OTHER = address(0xCA7);

    CubsBounties bounties;
    BountyToken token;

    function setUp() public {
        vm.etch(TOKEN, address(new BountyToken()).code);
        token = BountyToken(TOKEN);
        bounties = new CubsBounties();
        vm.warp(1_000_000);
        token.mint(POSTER, 1_000_000 ether);
        vm.prank(POSTER);
        token.approve(address(bounties), type(uint256).max);
    }

    function _post(uint256 amount) internal returns (uint256) {
        vm.prank(POSTER);
        return bounties.post(amount, 3 days, "Fix the flaky test in the build", "https://github.com/example/repo/issues/1");
    }

    function _submit(uint256 id, address solver) internal {
        vm.prank(solver);
        bounties.submit(id, "https://github.com/example/repo/pull/2");
    }

    function _bounty(uint256 id) internal view returns (address poster, uint64 deadline, uint32 submissions, CubsBounties.Status status, uint256 amount) {
        return bounties.bounties(id);
    }

    // ── post ─────────────────────────────────────────────────────────────

    function testPostLocksTheReward() public {
        uint256 id = _post(1000 ether);
        (address poster, uint64 deadline, uint32 submissions, CubsBounties.Status status, uint256 amount) = _bounty(id);
        require(id == 1 && bounties.nextId() == 2, "ids start at 1");
        require(poster == POSTER && amount == 1000 ether && submissions == 0, "bounty recorded wrong");
        require(status == CubsBounties.Status.Open, "not open");
        require(deadline == block.timestamp + 3 days, "deadline wrong");
        require(token.balanceOf(address(bounties)) == 1000 ether && bounties.totalHeld() == 1000 ether, "reward not locked");
        require(_post(5 ether) == 2, "second id wrong");
    }

    function testPostRefusesBadInput() public {
        vm.startPrank(POSTER);
        vm.expectRevert(CubsBounties.ZeroAmount.selector);
        bounties.post(0, 3 days, "t", "");
        vm.expectRevert(CubsBounties.BadDuration.selector);
        bounties.post(1 ether, 1 days - 1, "t", "");
        vm.expectRevert(CubsBounties.BadDuration.selector);
        bounties.post(1 ether, 90 days + 1, "t", "");
        vm.expectRevert(CubsBounties.BadText.selector);
        bounties.post(1 ether, 3 days, "", "");
        vm.expectRevert(CubsBounties.BadText.selector);
        bounties.post(1 ether, 3 days, string(new bytes(141)), "");
        vm.expectRevert(CubsBounties.BadText.selector);
        bounties.post(1 ether, 3 days, "t", string(new bytes(301)));
        vm.stopPrank();
        // The longest allowed text and the shortest and longest durations are accepted.
        vm.startPrank(POSTER);
        bounties.post(1 ether, 1 days, string(new bytes(140)), string(new bytes(300)));
        bounties.post(1 ether, 90 days, "t", "");
        vm.stopPrank();
    }

    function testPostWithoutAllowanceFails() public {
        token.mint(OTHER, 10 ether);
        vm.prank(OTHER);
        vm.expectRevert(CubsBounties.TransferFailed.selector);
        bounties.post(10 ether, 3 days, "t", "");
    }

    function testPostLocksOnlyWhatArrived() public {
        vm.etch(TOKEN, address(new BountyFeeToken()).code);
        BountyFeeToken fee = BountyFeeToken(TOKEN);
        fee.mint(POSTER, 1000 ether);
        vm.prank(POSTER);
        fee.approve(address(bounties), type(uint256).max);
        uint256 id = _post(1000 ether);
        (,,,, uint256 amount) = _bounty(id);
        require(amount == 990 ether && bounties.totalHeld() == 990 ether, "counted more than arrived");
    }

    // ── submit ───────────────────────────────────────────────────────────

    function testSubmitCountsEachWalletOnce() public {
        uint256 id = _post(100 ether);
        _submit(id, SOLVER);
        _submit(id, SOLVER);
        _submit(id, OTHER);
        (,, uint32 submissions,,) = _bounty(id);
        require(submissions == 2, "a resubmission was counted twice");
        require(bounties.submitted(id, SOLVER) && bounties.submitted(id, OTHER), "submitters not recorded");
    }

    function testSubmitRules() public {
        uint256 id = _post(100 ether);
        vm.prank(POSTER);
        vm.expectRevert(CubsBounties.PosterCannotSubmit.selector);
        bounties.submit(id, "x");
        vm.prank(CUBS);
        vm.expectRevert(CubsBounties.PosterCannotSubmit.selector);
        bounties.submit(id, "x");
        vm.prank(SOLVER);
        vm.expectRevert(CubsBounties.BadText.selector);
        bounties.submit(id, "");
        vm.prank(SOLVER);
        vm.expectRevert(CubsBounties.BadText.selector);
        bounties.submit(id, string(new bytes(301)));
        vm.prank(SOLVER);
        vm.expectRevert(CubsBounties.NotOpen.selector);
        bounties.submit(99, "x");
        vm.warp(block.timestamp + 3 days);
        vm.prank(SOLVER);
        vm.expectRevert(CubsBounties.SubmissionsClosed.selector);
        bounties.submit(id, "x");
    }

    // ── award ────────────────────────────────────────────────────────────

    function testAwardPaysTheWinnerAndSplitsTheFee() public {
        uint256 id = _post(1000 ether);
        _submit(id, SOLVER);
        vm.prank(POSTER);
        bounties.award(id, SOLVER);
        require(token.balanceOf(SOLVER) == 950 ether, "winner got the wrong amount");
        require(token.balanceOf(DEAD) == 25 ether, "burn wrong");
        require(token.balanceOf(CUBS) == 25 ether, "Cubs share wrong");
        require(token.balanceOf(address(bounties)) == 0 && bounties.totalHeld() == 0, "reward left behind");
        (,,, CubsBounties.Status status,) = _bounty(id);
        require(status == CubsBounties.Status.Paid, "not marked paid");
        vm.prank(POSTER);
        vm.expectRevert(CubsBounties.NotOpen.selector);
        bounties.award(id, SOLVER);
    }

    function testAwardRules() public {
        uint256 id = _post(100 ether);
        _submit(id, SOLVER);
        vm.prank(OTHER);
        vm.expectRevert(CubsBounties.NotPoster.selector);
        bounties.award(id, SOLVER);
        vm.prank(CUBS);
        vm.expectRevert(CubsBounties.NotPoster.selector);
        bounties.award(id, SOLVER);
        vm.prank(POSTER);
        vm.expectRevert(CubsBounties.NotASubmitter.selector);
        bounties.award(id, OTHER);
        vm.prank(POSTER);
        vm.expectRevert(CubsBounties.NotASubmitter.selector);
        bounties.award(id, address(0));
        // Still allowed after the deadline and after the review period: the poster can always choose.
        vm.warp(block.timestamp + 3 days + 7 days + 1);
        vm.prank(POSTER);
        bounties.award(id, SOLVER);
    }

    // ── cancel ───────────────────────────────────────────────────────────

    function testCancelGivesEverythingBackWhileNobodySubmitted() public {
        uint256 before = token.balanceOf(POSTER);
        uint256 id = _post(100 ether);
        vm.prank(OTHER);
        vm.expectRevert(CubsBounties.NotPoster.selector);
        bounties.cancel(id);
        vm.prank(POSTER);
        bounties.cancel(id);
        require(token.balanceOf(POSTER) == before && bounties.totalHeld() == 0, "cancel kept something");
        vm.prank(POSTER);
        vm.expectRevert(CubsBounties.NotOpen.selector);
        bounties.cancel(id);
    }

    function testCancelRefusedOnceSomeoneSubmitted() public {
        uint256 id = _post(100 ether);
        _submit(id, SOLVER);
        vm.prank(POSTER);
        vm.expectRevert(CubsBounties.HasSubmissions.selector);
        bounties.cancel(id);
    }

    // ── resolve ──────────────────────────────────────────────────────────

    function testResolveWindow() public {
        uint256 id = _post(100 ether);
        _submit(id, SOLVER);
        (, uint64 deadline,,,) = _bounty(id);
        vm.prank(OTHER);
        vm.expectRevert(CubsBounties.NotCubs.selector);
        bounties.resolve(id, SOLVER);
        vm.warp(uint256(deadline) + 7 days - 1);
        vm.prank(CUBS);
        vm.expectRevert(CubsBounties.TooEarly.selector);
        bounties.resolve(id, SOLVER);
        vm.warp(uint256(deadline) + 7 days + 30 days);
        vm.prank(CUBS);
        vm.expectRevert(CubsBounties.TooLate.selector);
        bounties.resolve(id, SOLVER);
    }

    function testResolvePaysOnlySomeoneWhoSubmitted() public {
        uint256 id = _post(1000 ether);
        _submit(id, SOLVER);
        (, uint64 deadline,,,) = _bounty(id);
        vm.warp(uint256(deadline) + 7 days);
        vm.prank(CUBS);
        vm.expectRevert(CubsBounties.NotASubmitter.selector);
        bounties.resolve(id, CUBS);
        vm.prank(CUBS);
        vm.expectRevert(CubsBounties.NotASubmitter.selector);
        bounties.resolve(id, OTHER);
        vm.prank(CUBS);
        bounties.resolve(id, SOLVER);
        require(token.balanceOf(SOLVER) == 950 ether && token.balanceOf(CUBS) == 25 ether, "resolve paid wrong");
    }

    function testResolveCanGiveTheRewardBack() public {
        uint256 before = token.balanceOf(POSTER);
        uint256 id = _post(100 ether);
        _submit(id, SOLVER);
        (, uint64 deadline,,,) = _bounty(id);
        vm.warp(uint256(deadline) + 7 days);
        vm.prank(CUBS);
        bounties.resolve(id, address(0));
        require(token.balanceOf(POSTER) == before && token.balanceOf(CUBS) == 0, "refund wrong");
        (,,, CubsBounties.Status status,) = _bounty(id);
        require(status == CubsBounties.Status.Refunded, "not marked refunded");
    }

    function testResolveNeedsSubmissions() public {
        uint256 id = _post(100 ether);
        vm.warp(block.timestamp + 3 days + 7 days);
        vm.prank(CUBS);
        vm.expectRevert(CubsBounties.NoSubmissions.selector);
        bounties.resolve(id, address(0));
    }

    // ── reclaim ──────────────────────────────────────────────────────────

    function testReclaimAfterEveryoneHadTheirTurn() public {
        uint256 before = token.balanceOf(POSTER);
        uint256 id = _post(100 ether);
        _submit(id, SOLVER);
        (, uint64 deadline,,,) = _bounty(id);
        vm.warp(uint256(deadline) + 37 days - 1);
        vm.prank(POSTER);
        vm.expectRevert(CubsBounties.TooEarly.selector);
        bounties.reclaim(id);
        vm.warp(uint256(deadline) + 37 days);
        vm.prank(OTHER);
        vm.expectRevert(CubsBounties.NotPoster.selector);
        bounties.reclaim(id);
        vm.prank(POSTER);
        bounties.reclaim(id);
        require(token.balanceOf(POSTER) == before && bounties.totalHeld() == 0, "reclaim kept something");
        vm.prank(CUBS);
        vm.expectRevert(CubsBounties.NotOpen.selector);
        bounties.resolve(id, SOLVER);
    }

    // ── safety ───────────────────────────────────────────────────────────

    function testSecondEntryIsRefused() public {
        vm.etch(TOKEN, address(new ReenteringToken()).code);
        ReenteringToken evil = ReenteringToken(TOKEN);
        evil.mint(POSTER, 100 ether);
        vm.prank(POSTER);
        evil.approve(address(bounties), type(uint256).max);
        uint256 id = _post(100 ether);
        evil.setCallback(abi.encodeCall(CubsBounties.cancel, (id)));
        vm.prank(POSTER);
        vm.expectRevert(CubsBounties.TransferFailed.selector);
        bounties.cancel(id);
        require(bounties.totalHeld() == 100 ether, "reward moved");
    }

    function testFuzzSplitAddsUp(uint256 amount) public {
        vm.assume(amount < type(uint256).max / 10_000);
        (uint256 paid, uint256 burned, uint256 toCubs) = bounties.split(amount);
        require(paid + burned + toCubs == amount, "split does not add up");
        require(burned + toCubs <= amount / 20, "fee above 5%");
        require(burned <= toCubs && toCubs - burned <= 1, "fee halves differ");
    }

    function testFuzzRewardAlwaysLeavesWhole(uint96 amount, uint8 path) public {
        vm.assume(amount > 0);
        token.mint(POSTER, amount);
        uint256 id = _post(amount);
        uint256 heldBefore = token.balanceOf(address(bounties));
        uint256 p = path % 3;
        if (p == 0) {
            vm.prank(POSTER);
            bounties.cancel(id);
        } else {
            _submit(id, SOLVER);
            if (p == 1) {
                vm.prank(POSTER);
                bounties.award(id, SOLVER);
            } else {
                (, uint64 deadline,,,) = _bounty(id);
                vm.warp(uint256(deadline) + 37 days);
                vm.prank(POSTER);
                bounties.reclaim(id);
            }
        }
        require(heldBefore == amount, "locked wrong");
        require(token.balanceOf(address(bounties)) == 0 && bounties.totalHeld() == 0, "something stayed behind");
    }
}

/// Drives random posts, submissions and settlements for the invariant test.
contract BountiesHandler {
    VmB constant vm = VmB(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant CUBS = 0xF8Bcb13186e77d568eE94396767B460b5640e4fd;
    CubsBounties public immutable bounties;
    BountyToken public immutable token;
    address[3] internal people = [address(0x1001), address(0x1002), address(0x1003)];
    uint256 public openSum;

    constructor(CubsBounties b, BountyToken t) {
        bounties = b;
        token = t;
        for (uint256 i; i < 3; i++) {
            t.mint(people[i], 1e30);
            vm.prank(people[i]);
            t.approve(address(b), type(uint256).max);
        }
    }

    function post(uint256 who, uint256 amount, uint256 duration) external {
        amount = 1 + (amount % 1e24);
        duration = 1 days + (duration % 89 days);
        vm.prank(people[who % 3]);
        bounties.post(amount, duration, "t", "");
        openSum += amount;
    }

    function submit(uint256 id, uint256 who) external {
        id = _id(id);
        (address poster, uint64 deadline,, CubsBounties.Status status,) = bounties.bounties(id);
        address solver = people[who % 3];
        if (status != CubsBounties.Status.Open || block.timestamp >= deadline || solver == poster) return;
        vm.prank(solver);
        bounties.submit(id, "https://example.com");
    }

    function award(uint256 id, uint256 who) external {
        id = _id(id);
        (address poster,,, CubsBounties.Status status, uint256 amount) = bounties.bounties(id);
        address winner = people[who % 3];
        if (status != CubsBounties.Status.Open || !bounties.submitted(id, winner)) return;
        vm.prank(poster);
        bounties.award(id, winner);
        openSum -= amount;
    }

    function cancel(uint256 id) external {
        id = _id(id);
        (address poster,, uint32 submissions, CubsBounties.Status status, uint256 amount) = bounties.bounties(id);
        if (status != CubsBounties.Status.Open || submissions != 0) return;
        vm.prank(poster);
        bounties.cancel(id);
        openSum -= amount;
    }

    function resolve(uint256 id, uint256 who, bool refund) external {
        id = _id(id);
        (, uint64 deadline, uint32 submissions, CubsBounties.Status status, uint256 amount) = bounties.bounties(id);
        address winner = refund ? address(0) : people[who % 3];
        if (status != CubsBounties.Status.Open || submissions == 0) return;
        if (block.timestamp < uint256(deadline) + 7 days || block.timestamp >= uint256(deadline) + 37 days) return;
        if (winner != address(0) && !bounties.submitted(id, winner)) return;
        vm.prank(CUBS);
        bounties.resolve(id, winner);
        openSum -= amount;
    }

    function reclaim(uint256 id) external {
        id = _id(id);
        (address poster, uint64 deadline,, CubsBounties.Status status, uint256 amount) = bounties.bounties(id);
        if (status != CubsBounties.Status.Open || block.timestamp < uint256(deadline) + 37 days) return;
        vm.prank(poster);
        bounties.reclaim(id);
        openSum -= amount;
    }

    function wait(uint256 secondsAhead) external {
        vm.warp(block.timestamp + (secondsAhead % 20 days));
    }

    function _id(uint256 id) internal view returns (uint256) {
        uint256 next = bounties.nextId();
        return next == 1 ? 1 : 1 + (id % (next - 1));
    }
}

contract CubsBountiesInvariantTest {
    VmB constant vm = VmB(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant TOKEN = 0xF2883CC7F288d249Eb8D707592BF262bC823b67c;
    CubsBounties bounties;
    BountyToken token;
    BountiesHandler handler;

    function setUp() public {
        vm.etch(TOKEN, address(new BountyToken()).code);
        token = BountyToken(TOKEN);
        bounties = new CubsBounties();
        vm.warp(1_000_000);
        handler = new BountiesHandler(bounties, token);
    }

    function targetContracts() public view returns (address[] memory targets) {
        targets = new address[](1);
        targets[0] = address(handler);
    }

    /// What the contract holds is exactly what it owes to open bounties.
    function invariant_holdsExactlyWhatItOwes() public view {
        require(token.balanceOf(address(bounties)) == bounties.totalHeld(), "balance and total differ");
        require(bounties.totalHeld() == handler.openSum(), "total differs from the open rewards");
    }
}

/// Runs against a fork of Robinhood Chain (FORK=1 forge test --fork-url <rpc> --evm-version cancun) with the real $CUBS.
contract CubsBountiesForkTest {
    VmB constant vm = VmB(address(uint160(uint256(keccak256("hevm cheat code")))));
    BountyToken constant CUBS_TOKEN = BountyToken(0xF2883CC7F288d249Eb8D707592BF262bC823b67c);
    /// The staking contract, which really holds $CUBS on mainnet. Only borrowed as a sender on the fork.
    address constant HOLDER = 0x3dd9A43a11f302AaaDc1b0E88bfEA82692d0db2d;
    address constant CUBS = 0xF8Bcb13186e77d568eE94396767B460b5640e4fd;
    address constant DEAD = 0x000000000000000000000000000000000000dEaD;
    address constant SOLVER = address(0xB0B);

    function testRealTokenPostSubmitAward() public {
        if (!vm.envOr("FORK", false)) return;
        CubsBounties bounties = new CubsBounties();
        uint256 holderBefore = CUBS_TOKEN.balanceOf(HOLDER);
        uint256 deadBefore = CUBS_TOKEN.balanceOf(DEAD);
        uint256 cubsBefore = CUBS_TOKEN.balanceOf(CUBS);
        require(holderBefore >= 1000 ether, "holder has too little to test with");
        vm.prank(HOLDER);
        CUBS_TOKEN.approve(address(bounties), 1000 ether);
        vm.prank(HOLDER);
        uint256 id = bounties.post(1000 ether, 2 days, "Fork test", "");
        require(CUBS_TOKEN.balanceOf(address(bounties)) == 1000 ether, "reward did not arrive whole");
        require(holderBefore - CUBS_TOKEN.balanceOf(HOLDER) == 1000 ether, "poster paid wrong");
        vm.prank(SOLVER);
        bounties.submit(id, "https://example.com/pr/1");
        vm.prank(HOLDER);
        bounties.award(id, SOLVER);
        require(CUBS_TOKEN.balanceOf(SOLVER) == 950 ether, "winner paid wrong");
        require(CUBS_TOKEN.balanceOf(DEAD) - deadBefore == 25 ether, "burn wrong");
        require(CUBS_TOKEN.balanceOf(CUBS) - cubsBefore == 25 ether, "Cubs share wrong");
        require(CUBS_TOKEN.balanceOf(address(bounties)) == 0, "reward left behind");
    }
}
