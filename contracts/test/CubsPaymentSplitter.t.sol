// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {CubsPaymentSplitter} from "../src/CubsPaymentSplitter.sol";

/// The Foundry cheatcodes used here, declared locally so the tests need no library.
interface Vm {
    function prank(address) external;
    function etch(address, bytes calldata) external;
    function expectRevert(bytes calldata) external;
    function expectRevert(bytes4) external;
    function assume(bool) external;
}

/// A plain ERC-20 that returns true. Its code is placed at the $CUBS address for the unit tests.
contract MockToken {
    mapping(address => uint256) public balanceOf;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

/// An ERC-20 that returns nothing from transfer, like some older tokens.
contract NoReturnToken {
    mapping(address => uint256) public balanceOf;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function transfer(address to, uint256 amount) external {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
    }
}

/// An ERC-20 that reports failure instead of reverting.
contract FalseToken {
    mapping(address => uint256) public balanceOf;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function transfer(address, uint256) external pure returns (bool) {
        return false;
    }
}

contract CubsPaymentSplitterTest {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant CUBS = 0xF2883CC7F288d249Eb8D707592BF262bC823b67c;
    address constant DEAD = 0x000000000000000000000000000000000000dEaD;
    address constant WALLET = 0xF8Bcb13186e77d568eE94396767B460b5640e4fd;

    MockToken token;
    CubsPaymentSplitter splitter;

    function setUp() public {
        vm.etch(CUBS, type(MockToken).runtimeCode);
        token = MockToken(CUBS);
        splitter = new CubsPaymentSplitter();
    }

    function _eq(uint256 a, uint256 b, string memory what) internal pure {
        require(a == b, what);
    }

    function test_addresses_are_the_real_ones() public view {
        require(address(splitter.TOKEN()) == CUBS, "token");
        require(splitter.DEAD() == DEAD, "dead");
        require(splitter.CUBS_WALLET() == WALLET, "wallet");
        _eq(splitter.BURN_BPS() + splitter.CUBS_WALLET_BPS(), 10_000, "shares add up");
    }

    function test_splits_25_burn_75_wallet() public {
        token.mint(address(splitter), 1_000e18);
        splitter.split();
        _eq(token.balanceOf(DEAD), 250e18, "burned");
        _eq(token.balanceOf(WALLET), 750e18, "wallet");
        _eq(token.balanceOf(address(splitter)), 0, "left behind");
    }

    function test_rounding_goes_to_the_wallet_and_nothing_is_left() public {
        token.mint(address(splitter), 7);
        splitter.split();
        _eq(token.balanceOf(DEAD), 1, "burned");
        _eq(token.balanceOf(WALLET), 6, "wallet");
        _eq(token.balanceOf(address(splitter)), 0, "left behind");
    }

    function test_one_unit_goes_to_the_wallet() public {
        token.mint(address(splitter), 1);
        splitter.split();
        _eq(token.balanceOf(DEAD), 0, "burned");
        _eq(token.balanceOf(WALLET), 1, "wallet");
    }

    function test_anyone_can_split_with_the_same_result() public {
        token.mint(address(splitter), 400);
        vm.prank(address(0xCAFE));
        splitter.split();
        _eq(token.balanceOf(DEAD), 100, "burned");
        _eq(token.balanceOf(WALLET), 300, "wallet");
        _eq(token.balanceOf(address(0xCAFE)), 0, "caller gets nothing");
    }

    function test_second_split_only_moves_new_tokens() public {
        token.mint(address(splitter), 400);
        splitter.split();
        token.mint(address(splitter), 800);
        splitter.split();
        _eq(token.balanceOf(DEAD), 300, "burned");
        _eq(token.balanceOf(WALLET), 900, "wallet");
    }

    function test_empty_split_reverts() public {
        vm.expectRevert(CubsPaymentSplitter.NothingToSplit.selector);
        splitter.split();
    }

    function test_eth_cannot_be_sent() public {
        (bool ok,) = address(splitter).call{value: 1}("");
        require(!ok, "accepted ETH");
    }

    function test_token_without_return_value_works() public {
        vm.etch(CUBS, type(NoReturnToken).runtimeCode);
        NoReturnToken(CUBS).mint(address(splitter), 100);
        splitter.split();
        _eq(NoReturnToken(CUBS).balanceOf(DEAD), 25, "burned");
        _eq(NoReturnToken(CUBS).balanceOf(WALLET), 75, "wallet");
    }

    function test_token_returning_false_reverts_everything() public {
        vm.etch(CUBS, type(FalseToken).runtimeCode);
        FalseToken(CUBS).mint(address(splitter), 100);
        vm.expectRevert(abi.encodeWithSelector(CubsPaymentSplitter.TransferFailed.selector, DEAD, uint256(25)));
        splitter.split();
    }

    /// Whatever the amount, nothing is created or left behind, and the burn is exactly a quarter, rounded down.
    function testFuzz_split_conserves_and_burns_a_quarter(uint256 amount) public {
        vm.assume(amount > 0 && amount <= 1e9 * 1e18);
        token.mint(address(splitter), amount);
        splitter.split();
        _eq(token.balanceOf(DEAD) + token.balanceOf(WALLET), amount, "conserved");
        _eq(token.balanceOf(address(splitter)), 0, "left behind");
        _eq(token.balanceOf(DEAD), amount / 4, "burn share");
    }
}

/// Against the real $CUBS on a fork of Robinhood Chain:
///   forge test --match-contract Fork --fork-url https://rpc.mainnet.chain.robinhood.com --evm-version cancun
contract CubsPaymentSplitterForkTest {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant CUBS = 0xF2883CC7F288d249Eb8D707592BF262bC823b67c;
    /// The Uniswap v4 PoolManager, the largest $CUBS holder, used here only as a source of tokens on the fork.
    address constant HOLDER = 0x8366a39CC670B4001A1121B8F6A443A643e40951;
    address constant DEAD = 0x000000000000000000000000000000000000dEaD;
    address constant WALLET = 0xF8Bcb13186e77d568eE94396767B460b5640e4fd;

    function test_fork_real_cubs_splits_exactly() public {
        if (CUBS.code.length == 0) return; // not on a fork
        CubsPaymentSplitter splitter = new CubsPaymentSplitter();
        MockToken cubs = MockToken(CUBS); // only balanceOf and transfer are used, which $CUBS has
        uint256 deadBefore = cubs.balanceOf(DEAD);
        uint256 walletBefore = cubs.balanceOf(WALLET);
        vm.prank(HOLDER);
        require(cubs.transfer(address(splitter), 1_000_003e18), "send");
        require(cubs.balanceOf(address(splitter)) == 1_000_003e18, "a transfer tax would break matching");
        splitter.split();
        require(cubs.balanceOf(DEAD) - deadBefore == 250_000_75e16, "burned");
        require(cubs.balanceOf(WALLET) - walletBefore == 750_002_25e16, "wallet");
        require(cubs.balanceOf(address(splitter)) == 0, "left behind");
    }
}
