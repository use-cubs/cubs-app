// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IERC20Bounties {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @title Cubs bounties
/// @notice Anyone can post a task with a $CUBS reward locked here. Anyone else can submit work for it before the
///         deadline. The poster picks the winner from the people who submitted. The winner gets the reward minus a 5%
///         fee: half of the fee is burned, half goes to the Cubs wallet.
/// @dev There is no owner, no admin function, no pause and no constructor argument. Every rule below is fixed in this
///      source. The Cubs wallet has exactly one power, `resolve`, and only on a bounty that has submissions, only once
///      its poster has let the review week pass without choosing, and only for the following 30 days. Even then it can
///      pay only someone who submitted, or give the reward back to the poster; it can never send a reward to itself.
///      After those 30 days the poster can take the reward back with `reclaim`, so no reward can be stuck here for good.
///      $CUBS sent here by a plain transfer, without `post`, belongs to nobody and stays here for good.
contract CubsBounties {
    /// @notice $CUBS on Robinhood Chain.
    IERC20Bounties public constant TOKEN = IERC20Bounties(0xF2883CC7F288d249Eb8D707592BF262bC823b67c);
    /// @notice The burn address. Nobody holds its key.
    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;
    /// @notice The Cubs wallet: receives half of each fee and can `resolve` a bounty its poster left undecided.
    address public constant CUBS_WALLET = 0xF8Bcb13186e77d568eE94396767B460b5640e4fd;

    /// @notice The fee taken from a reward when it is paid out, in basis points. Half burned, half to the Cubs wallet.
    uint256 public constant FEE_BPS = 500;
    /// @notice The shortest and longest time a bounty can stay open for submissions.
    uint256 public constant MIN_DURATION = 1 days;
    uint256 public constant MAX_DURATION = 90 days;
    /// @notice After the deadline, how long only the poster can choose.
    uint256 public constant REVIEW_PERIOD = 7 days;
    /// @notice After the review period, how long the Cubs wallet can resolve before the poster can reclaim.
    uint256 public constant RESOLVE_PERIOD = 30 days;
    /// @notice The longest title and link, in bytes.
    uint256 public constant MAX_TITLE = 140;
    uint256 public constant MAX_LINK = 300;

    enum Status {
        None,
        Open,
        Paid,
        Refunded
    }

    struct Bounty {
        address poster;
        uint64 deadline;
        uint32 submissions;
        Status status;
        uint256 amount;
    }

    /// @notice Every bounty, by id. Ids start at 1.
    mapping(uint256 => Bounty) public bounties;
    /// @notice Whether a wallet has submitted work for a bounty.
    mapping(uint256 => mapping(address => bool)) public submitted;
    /// @notice The id the next bounty gets.
    uint256 public nextId = 1;
    /// @notice The sum of the rewards of every open bounty: what this contract owes.
    uint256 public totalHeld;

    uint256 private locked = 1;

    event Posted(uint256 indexed id, address indexed poster, uint256 amount, uint64 deadline, string title, string link);
    event Submitted(uint256 indexed id, address indexed solver, string link);
    event Awarded(uint256 indexed id, address indexed winner, uint256 paid, uint256 burned, uint256 toCubs, bool byCubs);
    event Refunded(uint256 indexed id, address indexed poster, uint256 amount, bool byCubs);

    error ZeroAmount();
    error BadDuration();
    error BadText();
    error NotOpen();
    error NotPoster();
    error NotCubs();
    error SubmissionsClosed();
    error PosterCannotSubmit();
    error NotASubmitter();
    error HasSubmissions();
    error NoSubmissions();
    error TooEarly();
    error TooLate();
    error TransferFailed();
    error Reentered();

    modifier once() {
        if (locked != 1) revert Reentered();
        locked = 2;
        _;
        locked = 1;
    }

    /// @notice Post a bounty: lock `amount` $CUBS (approve this contract first) until `duration` seconds from now.
    /// @dev Records what actually arrived, so a token that took a fee on transfer could never be over-counted. The balance
    ///      is read on both sides of the transfer to measure that, and `once` blocks a second entry in between.
    function post(uint256 amount, uint256 duration, string calldata title, string calldata link) external once returns (uint256 id) {
        if (amount == 0) revert ZeroAmount();
        if (duration < MIN_DURATION || duration > MAX_DURATION) revert BadDuration();
        if (bytes(title).length == 0 || bytes(title).length > MAX_TITLE || bytes(link).length > MAX_LINK) revert BadText();
        uint256 before = TOKEN.balanceOf(address(this));
        _call(abi.encodeCall(IERC20Bounties.transferFrom, (msg.sender, address(this), amount)));
        uint256 received = TOKEN.balanceOf(address(this)) - before;
        if (received == 0) revert ZeroAmount();
        id = nextId++;
        uint64 deadline = uint64(block.timestamp + duration);
        bounties[id] = Bounty({poster: msg.sender, deadline: deadline, submissions: 0, status: Status.Open, amount: received});
        totalHeld += received;
        emit Posted(id, msg.sender, received, deadline, title, link);
    }

    /// @notice Submit work for a bounty before its deadline. Submitting again replaces your link.
    function submit(uint256 id, string calldata link) external {
        Bounty storage b = bounties[id];
        if (b.status != Status.Open) revert NotOpen();
        if (block.timestamp >= b.deadline) revert SubmissionsClosed();
        if (msg.sender == b.poster || msg.sender == CUBS_WALLET) revert PosterCannotSubmit();
        if (bytes(link).length == 0 || bytes(link).length > MAX_LINK) revert BadText();
        if (!submitted[id][msg.sender]) {
            submitted[id][msg.sender] = true;
            b.submissions += 1;
        }
        emit Submitted(id, msg.sender, link);
    }

    /// @notice The poster pays the reward to someone who submitted. Allowed at any time while the bounty is open.
    function award(uint256 id, address winner) external once {
        Bounty storage b = bounties[id];
        if (b.status != Status.Open) revert NotOpen();
        if (msg.sender != b.poster) revert NotPoster();
        if (!submitted[id][winner]) revert NotASubmitter();
        _pay(id, b, winner, false);
    }

    /// @notice The poster takes the reward back while nobody has submitted. No fee.
    function cancel(uint256 id) external once {
        Bounty storage b = bounties[id];
        if (b.status != Status.Open) revert NotOpen();
        if (msg.sender != b.poster) revert NotPoster();
        if (b.submissions != 0) revert HasSubmissions();
        _refund(id, b, false);
    }

    /// @notice The Cubs wallet settles a bounty the poster left undecided: pays someone who submitted, or, with
    ///         `winner` zero, gives the whole reward back to the poster. Only between the end of the review period and
    ///         the end of the resolve period.
    function resolve(uint256 id, address winner) external once {
        if (msg.sender != CUBS_WALLET) revert NotCubs();
        Bounty storage b = bounties[id];
        if (b.status != Status.Open) revert NotOpen();
        if (b.submissions == 0) revert NoSubmissions();
        uint256 opens = uint256(b.deadline) + REVIEW_PERIOD;
        if (block.timestamp < opens) revert TooEarly();
        if (block.timestamp >= opens + RESOLVE_PERIOD) revert TooLate();
        if (winner == address(0)) {
            _refund(id, b, true);
        } else {
            if (!submitted[id][winner]) revert NotASubmitter();
            _pay(id, b, winner, true);
        }
    }

    /// @notice The poster takes the reward back once both the review and the resolve periods have passed. No fee.
    function reclaim(uint256 id) external once {
        Bounty storage b = bounties[id];
        if (b.status != Status.Open) revert NotOpen();
        if (msg.sender != b.poster) revert NotPoster();
        if (block.timestamp < uint256(b.deadline) + REVIEW_PERIOD + RESOLVE_PERIOD) revert TooEarly();
        _refund(id, b, false);
    }

    /// @notice What a winner of `amount` receives, and how the fee splits.
    function split(uint256 amount) public pure returns (uint256 paid, uint256 burned, uint256 toCubs) {
        uint256 fee = (amount * FEE_BPS) / 10_000;
        burned = fee / 2;
        toCubs = fee - burned;
        paid = amount - fee;
    }

    function _pay(uint256 id, Bounty storage b, address winner, bool byCubs) private {
        uint256 amount = b.amount;
        b.status = Status.Paid;
        totalHeld -= amount;
        (uint256 paid, uint256 burned, uint256 toCubs) = split(amount);
        emit Awarded(id, winner, paid, burned, toCubs, byCubs);
        _send(winner, paid);
        _send(DEAD, burned);
        _send(CUBS_WALLET, toCubs);
    }

    function _refund(uint256 id, Bounty storage b, bool byCubs) private {
        uint256 amount = b.amount;
        b.status = Status.Refunded;
        totalHeld -= amount;
        emit Refunded(id, b.poster, amount, byCubs);
        _send(b.poster, amount);
    }

    function _send(address to, uint256 amount) private {
        if (amount == 0) return;
        _call(abi.encodeCall(IERC20Bounties.transfer, (to, amount)));
    }

    /// @dev Accepts tokens that return true and tokens that return nothing; anything else reverts.
    function _call(bytes memory data) private {
        (bool ok, bytes memory ret) = address(TOKEN).call(data);
        if (!ok || (ret.length != 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
    }
}
