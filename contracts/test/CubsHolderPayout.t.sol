// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {CubsHolderPayout, PoolKey, SwapParams} from "../src/CubsHolderPayout.sol";

interface VmP {
    function prank(address) external;
    function deal(address, uint256) external;
    function etch(address, bytes calldata) external;
    function expectRevert(bytes calldata) external;
    function expectRevert(bytes4) external;
}

/// Plain $CUBS: no fee on transfers, no list of blocked wallets, like the real one.
contract MockCubs {
    mapping(address => uint256) public balanceOf;
    bool public says = true;

    error NotEnough();

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function answer(bool value) external {
        says = value;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        if (balanceOf[msg.sender] < amount) revert NotEnough();
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return says;
    }
}

/// The holder share contract, as far as this one asks it: who the payer is.
contract MockShare {
    address public payer;

    function setPayer(address next) external {
        payer = next;
    }
}

interface ICallback {
    function unlockCallback(bytes calldata data) external returns (bytes memory);
}

/// Uniswap v4's way of working: everything happens inside `unlock`, which only ends well when all debts are settled.
contract MockManager {
    MockCubs constant CUBS = MockCubs(0xF2883CC7F288d249Eb8D707592BF262bC823b67c);
    address constant HOOK = 0xB496109611aAFb4F4B3792fff19F7bc80e5D65Cc;
    uint256 public rate;
    int256 public ethOwed;
    int256 public cubsOwed;
    CubsHolderPayout public again;

    error WrongPool();
    error CurrencyNotSettled();

    function setRate(uint256 cubsPerEth) external {
        rate = cubsPerEth;
    }

    /// From now on, every swap tries to get back into `target`.
    function reenter(CubsHolderPayout target) external {
        again = target;
    }

    function unlock(bytes calldata data) external returns (bytes memory result) {
        result = ICallback(msg.sender).unlockCallback(data);
        if (ethOwed != 0 || cubsOwed != 0) revert CurrencyNotSettled();
    }

    function swap(PoolKey calldata key, SwapParams calldata params, bytes calldata) external returns (int256) {
        if (key.currency0 != address(0) || key.currency1 != address(CUBS) || key.fee != 0 || key.tickSpacing != 200 || key.hooks != HOOK) revert WrongPool();
        if (!params.zeroForOne || params.amountSpecified >= 0) revert WrongPool();
        if (address(again) != address(0)) {
            address[] memory who = new address[](1);
            uint256[] memory much = new uint256[](1);
            (who[0], much[0]) = (address(this), 1);
            again.pay(again.nextBatch(), who, much);
        }
        int256 out = (-params.amountSpecified * int256(rate)) / 1e18;
        ethOwed += -params.amountSpecified;
        cubsOwed += out;
        return (params.amountSpecified << 128) | out;
    }

    function settle() external payable returns (uint256) {
        ethOwed -= int256(msg.value);
        return msg.value;
    }

    function take(address currency, address to, uint256 amount) external {
        require(currency == address(CUBS), "took the wrong token");
        cubsOwed -= int256(amount);
        CUBS.transfer(to, amount);
    }
}

/// Puts the three contracts this one talks to at their real addresses.
abstract contract PayoutScene {
    VmP constant vm = VmP(address(uint160(uint256(keccak256("hevm cheat code")))));
    MockCubs constant CUBS = MockCubs(0xF2883CC7F288d249Eb8D707592BF262bC823b67c);
    MockShare constant SHARE = MockShare(0xCC2D799426eb6bC40B539F69Ea6C7c8e00C5481e);
    MockManager constant MANAGER = MockManager(0x8366a39CC670B4001A1121B8F6A443A643e40951);
    address constant PAYER = address(0xBA1E);
    address constant ANA = address(0xA11CE);
    address constant BEN = address(0xB0B);
    /// What one ETH buys in these tests.
    uint256 constant RATE = 50_000_000;

    CubsHolderPayout internal payout;

    function _scene() internal {
        vm.etch(address(CUBS), address(new MockCubs()).code);
        vm.etch(address(SHARE), address(new MockShare()).code);
        vm.etch(address(MANAGER), address(new MockManager()).code);
        CUBS.answer(true);
        CUBS.mint(address(MANAGER), type(uint128).max);
        SHARE.setPayer(PAYER);
        MANAGER.setRate(RATE * 1e18);
        payout = new CubsHolderPayout();
    }

    function _two(address a, uint256 x, address b, uint256 y) internal pure returns (address[] memory who, uint256[] memory much) {
        who = new address[](2);
        much = new uint256[](2);
        (who[0], who[1], much[0], much[1]) = (a, b, x, y);
    }
}

contract CubsHolderPayoutTest is PayoutScene {
    function setUp() public {
        _scene();
        vm.deal(address(this), type(uint128).max);
    }

    function _fund(uint256 amount) private {
        (bool ok, ) = address(payout).call{value: amount}("");
        require(ok, "the contract refused ETH");
    }

    function _bought(uint256 amount) private {
        _fund(amount);
        vm.prank(PAYER);
        payout.buy(0);
    }

    /* buy */

    function testBuySpendsAllTheEthAndKeepsTheCubs() public {
        _fund(0.3 ether);
        _fund(0.1 ether);
        vm.prank(PAYER);
        (uint256 spent, uint256 bought) = payout.buy(20_000_000 ether);
        require(spent == 0.4 ether && bought == 20_000_000 ether, "answer");
        require(address(payout).balance == 0 && CUBS.balanceOf(address(payout)) == bought, "money");
        require(address(MANAGER).balance == 0.4 ether && payout.totalSpent() == 0.4 ether, "books");
    }

    function testBuyAddsToWhatIsThere() public {
        CUBS.mint(address(payout), 7 ether);
        _fund(1 ether);
        vm.prank(PAYER);
        (, uint256 bought) = payout.buy(0);
        require(bought == RATE * 1e18 && CUBS.balanceOf(address(payout)) == bought + 7 ether, "only what was bought is counted");
        _fund(1 ether);
        vm.prank(PAYER);
        payout.buy(0);
        require(payout.totalSpent() == 2 ether, "books");
    }

    function testBuyWithNothingReverts() public {
        vm.prank(PAYER);
        vm.expectRevert(CubsHolderPayout.NothingToSpend.selector);
        payout.buy(0);
    }

    function testABadPriceIsRefusedAndTheEthStays() public {
        _fund(1 ether);
        vm.prank(PAYER);
        vm.expectRevert(abi.encodeWithSelector(CubsHolderPayout.TooLittle.selector, RATE * 1e18));
        payout.buy(RATE * 1e18 + 1);
        require(address(payout).balance == 1 ether && payout.totalSpent() == 0, "something moved");
        vm.prank(PAYER);
        payout.buy(RATE * 1e18);
    }

    function testOnlyThePoolCallsBack() public {
        _fund(1 ether);
        vm.expectRevert(CubsHolderPayout.NotPool.selector);
        payout.unlockCallback(abi.encode(uint256(1 ether)));
        vm.prank(PAYER);
        vm.expectRevert(CubsHolderPayout.NotPool.selector);
        payout.unlockCallback(abi.encode(uint256(1 ether)));
    }

    /// Up to 79 billion ETH at up to 1.2 million $CUBS each. The pool's own sums stop at 128 bits.
    function testFuzzBuy(uint96 amount, uint80 rate) public {
        if (amount == 0) return;
        MANAGER.setRate(rate);
        _fund(amount);
        vm.prank(PAYER);
        (uint256 spent, uint256 bought) = payout.buy(0);
        require(spent == amount && bought == (uint256(amount) * rate) / 1e18, "answer");
        require(address(payout).balance == 0 && CUBS.balanceOf(address(payout)) == bought, "money");
    }

    /* who may */

    function testOnlyThePayer() public {
        _bought(1 ether);
        _fund(1 ether);
        (address[] memory who, uint256[] memory much) = _two(ANA, 1, BEN, 1);
        address[3] memory others = [address(this), 0xF8Bcb13186e77d568eE94396767B460b5640e4fd, ANA];
        for (uint256 i = 0; i < others.length; i++) {
            vm.prank(others[i]);
            vm.expectRevert(CubsHolderPayout.NotPayer.selector);
            payout.buy(0);
            vm.prank(others[i]);
            vm.expectRevert(CubsHolderPayout.NotPayer.selector);
            payout.pay(0, who, much);
        }
    }

    function testANewPayerInTheShareContractCountsHereAtOnce() public {
        _bought(1 ether);
        (address[] memory who, uint256[] memory much) = _two(ANA, 1, BEN, 1);
        SHARE.setPayer(BEN);
        vm.prank(PAYER);
        vm.expectRevert(CubsHolderPayout.NotPayer.selector);
        payout.pay(0, who, much);
        vm.prank(BEN);
        payout.pay(0, who, much);
        require(CUBS.balanceOf(ANA) == 1, "the new payer could not pay");
    }

    function testNothingElseRunsInTheMiddleOfABuy() public {
        _bought(1 ether);
        _fund(1 ether);
        SHARE.setPayer(address(MANAGER));
        MANAGER.reenter(payout);
        vm.prank(address(MANAGER));
        vm.expectRevert(CubsHolderPayout.Reentered.selector);
        payout.buy(0);
        require(CUBS.balanceOf(address(payout)) == RATE * 1e18, "something moved");
    }

    /* pay */

    function testPaySendsEachShareAndCounts() public {
        _bought(1 ether);
        (address[] memory who, uint256[] memory much) = _two(ANA, 30_000_000 ether, BEN, 15_000_000 ether);
        vm.prank(PAYER);
        payout.pay(0, who, much);
        require(CUBS.balanceOf(ANA) == much[0] && CUBS.balanceOf(BEN) == much[1], "holders");
        require(CUBS.balanceOf(address(payout)) == 5_000_000 ether, "the rest stays");
        require(payout.totalPaid() == 45_000_000 ether && payout.nextBatch() == 1, "books");
    }

    function testABatchIsPaidOnceAndInOrder() public {
        _bought(1 ether);
        (address[] memory who, uint256[] memory much) = _two(ANA, 5, BEN, 5);
        vm.prank(PAYER);
        vm.expectRevert(abi.encodeWithSelector(CubsHolderPayout.WrongBatch.selector, 0));
        payout.pay(1, who, much);
        vm.prank(PAYER);
        payout.pay(0, who, much);
        vm.prank(PAYER);
        vm.expectRevert(abi.encodeWithSelector(CubsHolderPayout.WrongBatch.selector, 1));
        payout.pay(0, who, much);
        require(CUBS.balanceOf(ANA) == 5, "paid twice");
    }

    function testAListThatDoesNotLineUpIsRefused() public {
        _bought(1 ether);
        vm.prank(PAYER);
        vm.expectRevert(CubsHolderPayout.BadList.selector);
        payout.pay(0, new address[](0), new uint256[](0));
        vm.prank(PAYER);
        vm.expectRevert(CubsHolderPayout.BadList.selector);
        payout.pay(0, new address[](2), new uint256[](1));
    }

    function testMoreThanThereIsMovesNothing() public {
        _bought(1 ether);
        (address[] memory who, uint256[] memory much) = _two(ANA, RATE * 1e18, BEN, 1);
        vm.prank(PAYER);
        vm.expectRevert(MockCubs.NotEnough.selector);
        payout.pay(0, who, much);
        require(CUBS.balanceOf(ANA) == 0 && payout.nextBatch() == 0 && payout.totalPaid() == 0, "something moved");
    }

    function testAmountsThatOverflowAreRefused() public {
        _bought(1 ether);
        (address[] memory who, uint256[] memory much) = _two(ANA, 1, BEN, type(uint256).max);
        vm.prank(PAYER);
        vm.expectRevert(abi.encodeWithSignature("Panic(uint256)", 0x11));
        payout.pay(0, who, much);
    }

    function testATransferThatSaysNoStopsTheBatch() public {
        _bought(1 ether);
        CUBS.answer(false);
        (address[] memory who, uint256[] memory much) = _two(ANA, 1, BEN, 1);
        vm.prank(PAYER);
        vm.expectRevert(CubsHolderPayout.TransferFailed.selector);
        payout.pay(0, who, much);
        require(payout.nextBatch() == 0, "the batch was used up");
    }

    function testCubsSentByHandCanBePaidOut() public {
        CUBS.mint(address(payout), 10);
        (address[] memory who, uint256[] memory much) = _two(ANA, 6, BEN, 4);
        vm.prank(PAYER);
        payout.pay(0, who, much);
        require(CUBS.balanceOf(ANA) == 6 && CUBS.balanceOf(BEN) == 4, "holders");
    }

    function testFuzzPay(uint64[] calldata parts) public {
        uint256 count = parts.length > 150 ? 150 : parts.length;
        if (count == 0) return;
        address[] memory who = new address[](count);
        uint256[] memory much = new uint256[](count);
        uint256 sum;
        for (uint256 i = 0; i < count; i++) {
            (who[i], much[i]) = (address(uint160(0x100000 + i)), parts[i]);
            sum += parts[i];
        }
        CUBS.mint(address(payout), sum + 3);
        vm.prank(PAYER);
        payout.pay(0, who, much);
        for (uint256 i = 0; i < count; i++) require(CUBS.balanceOf(who[i]) == parts[i], "a holder got something else");
        require(CUBS.balanceOf(address(payout)) == 3 && payout.totalPaid() == sum, "books");
    }
}

/// Does random things in a random order, and writes down what should have come of it.
contract PayoutHandler is PayoutScene {
    uint256 public sentEth;
    uint256 public boughtCubs;
    uint256 public givenCubs;
    uint256 public paidCubs;
    uint256 public batches;

    constructor() {
        _scene();
    }

    function target() external view returns (CubsHolderPayout) {
        return payout;
    }

    function fund(uint96 amount) external {
        vm.deal(address(this), amount);
        (bool ok, ) = address(payout).call{value: amount}("");
        require(ok, "the contract refused ETH");
        sentEth += amount;
    }

    function give(uint96 amount) external {
        CUBS.mint(address(payout), amount);
        givenCubs += amount;
    }

    function buy(uint64 rate) external {
        if (address(payout).balance == 0) return;
        MANAGER.setRate(rate);
        vm.prank(PAYER);
        (, uint256 bought) = payout.buy(0);
        boughtCubs += bought;
    }

    function pay(uint256 a, uint256 b) external {
        uint256 there = CUBS.balanceOf(address(payout));
        a = a % (there + 1);
        b = b % (there - a + 1);
        (address[] memory who, uint256[] memory much) = _two(ANA, a, BEN, b);
        vm.prank(PAYER);
        payout.pay(batches++, who, much);
        paidCubs += a + b;
    }
}

contract CubsHolderPayoutInvariants {
    MockCubs constant CUBS = MockCubs(0xF2883CC7F288d249Eb8D707592BF262bC823b67c);
    PayoutHandler private handler;

    function setUp() public {
        handler = new PayoutHandler();
    }

    function targetContracts() public view returns (address[] memory list) {
        list = new address[](1);
        list[0] = address(handler);
    }

    /// Every wei that came in is here or was spent in the pool, and every $CUBS is here or with a holder.
    function invariantNothingIsLost() public view {
        CubsHolderPayout payout = handler.target();
        require(address(payout).balance + payout.totalSpent() == handler.sentEth(), "ETH");
        require(CUBS.balanceOf(address(payout)) + handler.paidCubs() == handler.boughtCubs() + handler.givenCubs(), "$CUBS");
        require(payout.totalPaid() == handler.paidCubs() && payout.nextBatch() == handler.batches(), "books");
    }
}
