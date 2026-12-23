// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {CubsHolderShare} from "../src/CubsHolderShare.sol";

interface VmH {
    function prank(address) external;
    function deal(address, uint256) external;
    function etch(address, bytes calldata) external;
    function expectRevert(bytes calldata) external;
    function expectRevert(bytes4) external;
    function assume(bool) external;
}

/// The part of the Pons escrow this contract uses, placed at the real escrow's address for the tests.
contract MockEscrow {
    mapping(address => uint256) public balanceOf;

    error NothingOwed();
    error ClaimFailed();

    function credit(address recipient) external payable {
        balanceOf[recipient] += msg.value;
    }

    function claim() external {
        uint256 owed = balanceOf[msg.sender];
        if (owed == 0) revert NothingOwed();
        balanceOf[msg.sender] = 0;
        (bool ok, ) = msg.sender.call{value: owed}("");
        if (!ok) revert ClaimFailed();
    }
}

/// The Pons factory's rule: only the current recipient can name the next one.
contract MockFactory {
    address public recipient;

    error NotCreatorFeeRecipient();

    function start(address first) external {
        recipient = first;
    }

    function transferCreatorFeeRecipient(address, address next) external {
        if (msg.sender != recipient) revert NotCreatorFeeRecipient();
        recipient = next;
    }
}

/// Has no way to take ETH.
contract Refuser {}

/// Spends all the gas it is given.
contract GasBurner {
    receive() external payable {
        while (true) {}
    }
}

/// Accepts the ETH and answers with as much data as its gas allows.
contract LoudWallet {
    receive() external payable {
        assembly {
            return(0, 20000)
        }
    }
}

/// Tries to get back into the share contract while it is being paid.
contract Reenterer {
    CubsHolderShare private immutable share;
    bool public entered;

    constructor(CubsHolderShare target) {
        share = target;
    }

    receive() external payable {
        try share.collect() {
            entered = true;
        } catch {}
    }
}

/// A payer that tries to send the same batch again from inside its own refund.
contract GreedyPayer {
    CubsHolderShare private share;
    address[] private holders;
    uint256[] private amounts;
    bool public paidTwice;

    function aim(CubsHolderShare target, address holder, uint256 amount) external {
        share = target;
        holders.push(holder);
        amounts.push(amount);
    }

    function go(uint256 fee) external {
        share.pay(share.nextBatch(), holders, amounts, fee);
    }

    receive() external payable {
        try share.pay(share.nextBatch(), holders, amounts, 0) {
            paidTwice = true;
        } catch {}
    }
}

contract CubsHolderShareTest {
    VmH constant vm = VmH(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant CUBS_WALLET = 0xF8Bcb13186e77d568eE94396767B460b5640e4fd;
    MockEscrow constant ESCROW = MockEscrow(0xBb7CfC31ce0f041D8C63C6A21d8C1076e29EE95C);
    MockFactory constant FACTORY = MockFactory(0x134216dE473810945cD63d6c874e7a5c42E64ced);
    address constant PAYER = address(0xBA1E);
    address constant ANA = address(0xA11CE);
    address constant BEN = address(0xB0B);

    CubsHolderShare private share;

    function setUp() public {
        vm.etch(address(ESCROW), type(MockEscrow).runtimeCode);
        vm.etch(address(FACTORY), type(MockFactory).runtimeCode);
        share = new CubsHolderShare(PAYER);
        FACTORY.start(address(share));
        /* More than any uint96 the fuzz tests can pick. */
        vm.deal(address(this), type(uint128).max);
    }

    function _earn(uint256 amount) private {
        ESCROW.credit{value: amount}(address(share));
        share.collect();
    }

    function _two(address a, uint256 x, address b, uint256 y) private pure returns (address[] memory who, uint256[] memory much) {
        who = new address[](2);
        much = new uint256[](2);
        (who[0], who[1], much[0], much[1]) = (a, b, x, y);
    }

    function _one(address a, uint256 x) private pure returns (address[] memory who, uint256[] memory much) {
        who = new address[](1);
        much = new uint256[](1);
        (who[0], much[0]) = (a, x);
    }

    /* collect */

    function testCollectKeepsAQuarterAndPassesOnTheRest() public {
        ESCROW.credit{value: 1 ether}(address(share));
        (uint256 toHolders, uint256 toCubs) = share.collect();
        require(toHolders == 0.25 ether && toCubs == 0.75 ether, "split");
        require(share.pot() == 0.25 ether && address(share).balance == 0.25 ether, "pot");
        require(CUBS_WALLET.balance == 0.75 ether, "Cubs wallet");
    }

    function testAnyoneCanCollect() public {
        ESCROW.credit{value: 4 ether}(address(share));
        vm.prank(address(0xDEAD1));
        share.collect();
        require(CUBS_WALLET.balance == 3 ether && share.pot() == 1 ether, "same outcome for any caller");
    }

    function testThePotIsNeverSplitAgain() public {
        _earn(1 ether);
        _earn(1 ether);
        require(share.pot() == 0.5 ether && CUBS_WALLET.balance == 1.5 ether, "second collect touched the pot");
        vm.expectRevert(CubsHolderShare.NothingToCollect.selector);
        share.collect();
    }

    function testEthSentByHandIsSplitTheSameWay() public {
        (bool ok, ) = address(share).call{value: 2 ether}("");
        require(ok, "contract refused ETH");
        share.collect();
        require(share.pot() == 0.5 ether && CUBS_WALLET.balance == 1.5 ether, "split");
    }

    function testCollectWithNothingWaitingReverts() public {
        vm.expectRevert(CubsHolderShare.NothingToCollect.selector);
        share.collect();
    }

    function testIfTheCubsWalletRefusesNothingMoves() public {
        ESCROW.credit{value: 1 ether}(address(share));
        vm.etch(CUBS_WALLET, type(Refuser).runtimeCode);
        vm.expectRevert(CubsHolderShare.TransferFailed.selector);
        share.collect();
        require(ESCROW.balanceOf(address(share)) == 1 ether && share.pot() == 0, "fees left the escrow");
    }

    function testFuzzSplitIsExact(uint96 amount) public {
        vm.assume(amount > 0);
        ESCROW.credit{value: amount}(address(share));
        (uint256 toHolders, uint256 toCubs) = share.collect();
        require(toHolders + toCubs == amount, "lost a wei");
        require(toHolders == uint256(amount) / 4, "holders get a quarter, rounded down");
        require(address(share).balance == share.pot(), "balance and pot differ");
    }

    /* pay */

    function testPaySendsEachShareAndCounts() public {
        _earn(4 ether);
        (address[] memory who, uint256[] memory much) = _two(ANA, 0.6 ether, BEN, 0.3 ether);
        vm.prank(PAYER);
        share.pay(0, who, much, 0);
        require(ANA.balance == 0.6 ether && BEN.balance == 0.3 ether, "holders");
        require(share.pot() == 0.1 ether && share.totalPaid() == 0.9 ether && share.nextBatch() == 1, "books");
    }

    function testOnlyThePayerPays() public {
        _earn(4 ether);
        (address[] memory who, uint256[] memory much) = _one(ANA, 1);
        vm.expectRevert(CubsHolderShare.NotPayer.selector);
        share.pay(0, who, much, 0);
        vm.prank(CUBS_WALLET);
        vm.expectRevert(CubsHolderShare.NotPayer.selector);
        share.pay(0, who, much, 0);
    }

    function testABatchIsPaidOnceAndInOrder() public {
        _earn(4 ether);
        (address[] memory who, uint256[] memory much) = _one(ANA, 0.1 ether);
        vm.prank(PAYER);
        vm.expectRevert(abi.encodeWithSelector(CubsHolderShare.WrongBatch.selector, 0));
        share.pay(1, who, much, 0);
        vm.prank(PAYER);
        share.pay(0, who, much, 0);
        vm.prank(PAYER);
        vm.expectRevert(abi.encodeWithSelector(CubsHolderShare.WrongBatch.selector, 1));
        share.pay(0, who, much, 0);
        require(ANA.balance == 0.1 ether, "paid twice");
    }

    function testAListThatDoesNotLineUpIsRefused() public {
        _earn(4 ether);
        vm.prank(PAYER);
        vm.expectRevert(CubsHolderShare.BadList.selector);
        share.pay(0, new address[](0), new uint256[](0), 0);
        vm.prank(PAYER);
        vm.expectRevert(CubsHolderShare.BadList.selector);
        share.pay(0, new address[](2), new uint256[](1), 0);
    }

    function testNeverPaysMoreThanThePot() public {
        _earn(4 ether);
        /* Unsplit ETH in the contract is not the holders' yet. */
        (bool ok, ) = address(share).call{value: 10 ether}("");
        require(ok, "contract refused ETH");
        (address[] memory who, uint256[] memory much) = _one(ANA, 1 ether + 1);
        vm.prank(PAYER);
        vm.expectRevert(abi.encodeWithSignature("Panic(uint256)", 0x11));
        share.pay(0, who, much, 0);
        (who, much) = _one(ANA, 1 ether);
        vm.prank(PAYER);
        vm.expectRevert(abi.encodeWithSignature("Panic(uint256)", 0x11));
        share.pay(0, who, much, 1);
        require(ANA.balance == 0 && share.pot() == 1 ether, "something moved");
    }

    function testAWalletThatCannotTakeEthIsSkipped() public {
        _earn(4 ether);
        address refuser = address(new Refuser());
        (address[] memory who, uint256[] memory much) = _two(refuser, 0.4 ether, BEN, 0.5 ether);
        vm.prank(PAYER);
        share.pay(0, who, much, 0);
        require(refuser.balance == 0 && BEN.balance == 0.5 ether, "the next holder was not paid");
        require(share.pot() == 0.5 ether && share.totalPaid() == 0.5 ether, "the skipped share left the pot");
        require(address(share).balance == share.pot(), "balance and pot differ");
    }

    function testAGasBurnerCannotStopTheBatch() public {
        _earn(4 ether);
        (address[] memory who, uint256[] memory much) = _two(address(new GasBurner()), 0.4 ether, BEN, 0.5 ether);
        vm.prank(PAYER);
        uint256 before = gasleft();
        share.pay(0, who, much, 0);
        require(before - gasleft() < 250_000, "the burner cost too much");
        require(BEN.balance == 0.5 ether && share.pot() == 0.5 ether, "books");
    }

    function testALargeAnswerIsIgnored() public {
        _earn(4 ether);
        address loud = address(new LoudWallet());
        (address[] memory who, uint256[] memory much) = _two(loud, 0.4 ether, BEN, 0.5 ether);
        vm.prank(PAYER);
        share.pay(0, who, much, 0);
        require(loud.balance == 0.4 ether && BEN.balance == 0.5 ether, "holders");
    }

    function testNetworkFeeIsPaidBackUpToFivePercent() public {
        _earn(8 ether);
        (address[] memory who, uint256[] memory much) = _one(ANA, 1 ether);
        vm.prank(PAYER);
        vm.expectRevert(CubsHolderShare.NetworkFeeTooHigh.selector);
        share.pay(0, who, much, 0.05 ether + 1);
        vm.prank(PAYER);
        share.pay(0, who, much, 0.05 ether);
        require(PAYER.balance == 0.05 ether && share.pot() == 0.95 ether, "fee");
        require(share.totalPaid() == 1 ether, "the fee was counted as a payment to holders");
    }

    function testNoNetworkFeeForABatchThatPaidNobody() public {
        _earn(4 ether);
        (address[] memory who, uint256[] memory much) = _one(address(new Refuser()), 1 ether - 1);
        vm.prank(PAYER);
        vm.expectRevert(CubsHolderShare.NetworkFeeTooHigh.selector);
        share.pay(0, who, much, 1);
        vm.prank(PAYER);
        share.pay(0, who, much, 0);
        require(share.pot() == 1 ether && share.totalPaid() == 0, "books");
    }

    function testTwoHundredHoldersFitInOneBatch() public {
        _earn(4 ether);
        address[] memory who = new address[](200);
        uint256[] memory much = new uint256[](200);
        for (uint256 i = 0; i < 200; i++) {
            who[i] = address(uint160(0x100000 + i));
            vm.deal(who[i], 1);
            much[i] = 0.005 ether;
        }
        vm.prank(PAYER);
        uint256 before = gasleft();
        share.pay(0, who, much, 0);
        require(before - gasleft() < 4_000_000, "200 holders cost more gas than planned");
        require(share.pot() == 0 && share.totalPaid() == 1 ether, "books");
    }

    function testFuzzPayKeepsTheBooks(uint96 earned, uint96 a, uint96 b, uint96 fee, bool refuse) public {
        vm.assume(earned > 1_000);
        _earn(earned);
        uint256 pot = share.pot();
        uint256 x = uint256(a) % (pot / 2);
        uint256 y = uint256(b) % (pot / 2);
        address first = refuse ? address(new Refuser()) : ANA;
        uint256 paid = refuse ? y : x + y;
        uint256 room = pot - x - y;
        uint256 cap = (paid * 500) / 10_000;
        uint256 back = uint256(fee) % ((room < cap ? room : cap) + 1);
        (address[] memory who, uint256[] memory much) = _two(first, x, BEN, y);
        vm.prank(PAYER);
        share.pay(0, who, much, back);
        require(share.totalPaid() == paid && share.pot() == pot - paid - back, "books");
        require(address(share).balance == share.pot(), "balance and pot differ");
    }

    /* re-entry */

    function testAHolderCannotGetBackIn() public {
        _earn(4 ether);
        Reenterer sneaky = new Reenterer(share);
        (address[] memory who, uint256[] memory much) = _two(address(sneaky), 0.4 ether, BEN, 0.5 ether);
        vm.prank(PAYER);
        share.pay(0, who, much, 0);
        require(!sneaky.entered(), "got back in");
        require(address(sneaky).balance == 0.4 ether && share.pot() == 0.1 ether, "books");
    }

    function testThePayerCannotPayAgainFromInsideItsRefund() public {
        GreedyPayer greedy = new GreedyPayer();
        vm.prank(CUBS_WALLET);
        share.setPayer(address(greedy));
        _earn(8 ether);
        greedy.aim(share, ANA, 0.5 ether);
        greedy.go(0.01 ether);
        require(!greedy.paidTwice() && ANA.balance == 0.5 ether && share.nextBatch() == 1, "paid twice");
    }

    function testTheCubsWalletCannotCollectAgainFromInsideCollect() public {
        Reenterer sneaky = new Reenterer(share);
        vm.etch(CUBS_WALLET, address(sneaky).code);
        ESCROW.credit{value: 4 ether}(address(share));
        share.collect();
        require(share.pot() == 1 ether && CUBS_WALLET.balance == 3 ether, "books");
    }

    /* what the Cubs wallet can do */

    function testOnlyCubsNamesThePayer() public {
        vm.expectRevert(CubsHolderShare.NotCubs.selector);
        share.setPayer(ANA);
        vm.prank(PAYER);
        vm.expectRevert(CubsHolderShare.NotCubs.selector);
        share.setPayer(ANA);

        vm.prank(CUBS_WALLET);
        share.setPayer(ANA);
        require(share.payer() == ANA, "payer");
        _earn(4 ether);
        (address[] memory who, uint256[] memory much) = _one(BEN, 1);
        vm.prank(PAYER);
        vm.expectRevert(CubsHolderShare.NotPayer.selector);
        share.pay(0, who, much, 0);
    }

    function testOnlyCubsTakesTheFeesBackAndThePotIsStillPaid() public {
        _earn(4 ether);
        vm.prank(PAYER);
        vm.expectRevert(CubsHolderShare.NotCubs.selector);
        share.returnFees(PAYER);

        vm.prank(CUBS_WALLET);
        share.returnFees(CUBS_WALLET);
        require(FACTORY.recipient() == CUBS_WALLET, "recipient");
        (address[] memory who, uint256[] memory much) = _one(ANA, 1 ether);
        vm.prank(PAYER);
        share.pay(0, who, much, 0);
        require(ANA.balance == 1 ether && share.pot() == 0, "pot");
    }

    function testTheFixedPartsAreWhatThePageSays() public view {
        require(share.HOLDER_BPS() == 2_500 && share.MAX_NETWORK_FEE_BPS() == 500, "shares");
        require(share.CUBS_WALLET() == CUBS_WALLET && share.TOKEN() == 0xF2883CC7F288d249Eb8D707592BF262bC823b67c, "addresses");
        require(share.payer() == PAYER, "payer");
    }
}

/// Drives random fees, gifts, collects and batches for the invariant test.
contract HolderShareHandler {
    VmH constant vm = VmH(address(uint160(uint256(keccak256("hevm cheat code")))));
    MockEscrow constant ESCROW = MockEscrow(0xBb7CfC31ce0f041D8C63C6A21d8C1076e29EE95C);
    address constant PAYER = address(0xBA1E);

    CubsHolderShare private immutable share;
    address private immutable refuser;

    uint256 public earned;
    uint256 public toHolders;
    uint256 public toCubs;
    uint256 public paid;
    uint256 public fees;
    uint256 public batches;
    uint256 public collects;

    constructor(CubsHolderShare target) {
        share = target;
        refuser = address(new Refuser());
    }

    function credit(uint96 amount) external {
        uint256 value = uint256(amount) % 10 ether + 1;
        earned += value;
        ESCROW.credit{value: value}(address(share));
    }

    function gift(uint96 amount) external {
        uint256 value = uint256(amount) % 1 ether + 1;
        earned += value;
        (bool ok, ) = address(share).call{value: value}("");
        require(ok, "gift");
    }

    function collect() external {
        if (ESCROW.balanceOf(address(share)) == 0 && address(share).balance == share.pot()) return;
        (uint256 a, uint256 b) = share.collect();
        toHolders += a;
        toCubs += b;
        collects += 1;
    }

    function pay(uint8 count, uint256 seed, uint96 fee) external {
        uint256 pot = share.pot();
        uint256 n = uint256(count) % 8 + 1;
        address[] memory who = new address[](n);
        uint256[] memory much = new uint256[](n);
        uint256 left = pot;
        uint256 sent;
        for (uint256 i = 0; i < n; i++) {
            uint256 roll = uint256(keccak256(abi.encode(seed, i)));
            who[i] = roll % 5 == 0 ? refuser : address(uint160(0x200000 + (roll % 40)));
            much[i] = (roll >> 16) % (left / 2 + 1);
            left -= much[i];
            if (who[i] != refuser) sent += much[i];
        }
        uint256 cap = (sent * 500) / 10_000;
        uint256 back = uint256(fee) % ((left < cap ? left : cap) + 1);
        uint256 batch = share.nextBatch();
        vm.prank(PAYER);
        share.pay(batch, who, much, back);
        paid += sent;
        fees += back;
        batches += 1;
    }
}

contract CubsHolderShareInvariantTest {
    VmH constant vm = VmH(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant CUBS_WALLET = 0xF8Bcb13186e77d568eE94396767B460b5640e4fd;
    MockEscrow constant ESCROW = MockEscrow(0xBb7CfC31ce0f041D8C63C6A21d8C1076e29EE95C);

    CubsHolderShare private share;
    HolderShareHandler private handler;

    function setUp() public {
        vm.etch(address(ESCROW), type(MockEscrow).runtimeCode);
        share = new CubsHolderShare(address(0xBA1E));
        handler = new HolderShareHandler(share);
        vm.deal(address(handler), 1_000_000 ether);
    }

    function targetContracts() public view returns (address[] memory targets) {
        targets = new address[](1);
        targets[0] = address(handler);
    }

    /// Everything set aside for holders is either still in the pot, with a holder, or spent on network fees.
    function invariant_holdersMoneyIsAllAccountedFor() public view {
        require(share.pot() + handler.paid() + handler.fees() == handler.toHolders(), "holders' share");
        require(share.totalPaid() == handler.paid() && share.nextBatch() == handler.batches(), "counters");
    }

    /// The contract can always pay the pot, and every wei that came in is somewhere.
    function invariant_theContractHoldsThePot() public view {
        require(address(share).balance >= share.pot(), "pot not covered");
        uint256 waiting = ESCROW.balanceOf(address(share)) + address(share).balance;
        require(waiting + handler.toCubs() + handler.paid() + handler.fees() == handler.earned(), "a wei went missing");
        require(CUBS_WALLET.balance == handler.toCubs(), "Cubs wallet");
    }

    /// Cubs never gets more than 75% of what was split.
    function invariant_cubsGetsNoMoreThanItsShare() public view {
        uint256 split = handler.toHolders() + handler.toCubs();
        /* Each collect rounds the holders' quarter down by less than one wei. */
        require(handler.toCubs() * 4 <= split * 3 + 3 * handler.collects(), "Cubs took more");
    }
}
