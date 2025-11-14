// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import {IERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Permit.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

contract CryptoQuizzes is Initializable, UUPSUpgradeable, OwnableUpgradeable, PausableUpgradeable, ReentrancyGuardUpgradeable {
    using SafeERC20 for IERC20;
    // Users must complete registration (prepay) before this cutoff relative to quiz start
    uint32 public constant REGISTER_CUTOFF = 120; // seconds
    uint32 public constant REFERRAL_EXPIRE_DELAY = 30 days;
    uint8 public constant BASE_DECIMALS = 6;
    uint8 public constant MAX_TOKENS_PER_QUIZ = 5;
    uint8 public constant MAX_QUESTIONS = 10;
    uint16 public constant MAX_PARTICIPANTS = 1000; // max registrants per quiz
    uint16 public constant MIN_PARTICIPANTS = 5; // minimum participants required to start

    // Error codes to keep bytecode small (CQErr code -> meaning)
    // 1 token not accepted, 2 invalid entry/min, 3 start too soon, 4 commit ordering,
    // 5 reveal ordering, 6 claim ordering / quiz not ended, 7 commitment missing,
    // 8 zero token, 9 registration cutoff missed, 10 already registered,
    // 11 fee-on-transfer token, 12 quiz missing, 13 invalid time window,
    // 14 already committed, 15 commitment invalid, 16 not registered/no commit,
    // 17 zero recipient, 18 invalid basis points, 19 referral bps > fee,
    // 20 ref share invalid, 21 self referral, 22 inactive referrer,
    // 23 not creator/owner, 24 solution already revealed, 25 commitment mismatch,
    // 26 solution not revealed, 27 not winner, 28 no winners, 29 invalid payout token,
    // 30 insufficient token balance, 31 already claimed, 32 invalid ids length,
    // 33 quiz still active, 34 referral liabilities outstanding,
    // 35 nothing to withdraw/sweep, 36 insufficient pool / unfunded referral,
    // 37 distribution shortfall, 38 decimals invalid, 39 already revealed answer,
    // 40 already refunded, 41 winners already finalized, 42 max token limit reached,
    // 43 invalid question count, 44 length mismatch, 45 zero amount,
    // 46 winners not finalized, 47 max participants reached, 48 not quiz admin,
    // 49 minimum participants not met, 50 referral rewards expired
    error CQErr(uint8 code);

    struct Quiz {
        address creator;            // 20
        address token;              // 20
        address adminRecipient;     // 20
        uint96 entryFee;            // 12
        uint96 adminFeeBps;         // 12
        uint96 maxWinnersBps;       // 12
        uint8 baseDecimals;         // 1
        uint8 questionCount;        // 1
        bool winnersFinalized;      // 1
        uint64 revealCount;         // 8
        uint48 start;               // 6
        uint48 commitDeadline;      // 6
        uint48 revealDeadline;      // 6
        uint48 claimDeadline;       // 6
        bytes32 solutionPlainHash;  // 32
        bool solutionRevealed;      // 1
        bool adminFeeCharged;       // 1
        uint64 winnersCount;        // 8
        uint64 claimedCount;        // 8
        uint64 registeredCount;     // 8
        uint128 totalCommitted;     // 16
        uint128 claimedOut;         // 16
        uint128 adminFeeAmount;     // 16
        uint128 referralAccrued;    // 16
        bytes32[MAX_QUESTIONS] questionCommits;
        bytes32[MAX_QUESTIONS] questionPlainHashes;
        uint64 activeRegistrations;
        bool activeCountInitialized;
    }

    struct PoolSnapshot {
        uint256[MAX_TOKENS_PER_QUIZ] balances;
        uint256[MAX_TOKENS_PER_QUIZ] units;
        uint256 totalUnits;
    }

    uint256 public quizCount;
    mapping(uint256 => Quiz) public quizzes;

    // quizId => participant => state
    mapping(uint256 => mapping(address => bytes32)) public commitments;
    mapping(uint256 => mapping(address => bool)) public hasCommitted;
    mapping(uint256 => mapping(address => bool)) public hasRevealed;
    mapping(uint256 => mapping(address => bytes32)) public answerPlainHash;
    mapping(uint256 => mapping(address => bool)) public isWinner;
    mapping(uint256 => mapping(address => uint8)) public correctAnswers;
    mapping(uint256 => mapping(address => uint64)) private _revealOrder;
    mapping(uint256 => address[]) private _revealers;
    mapping(uint256 => mapping(address => bool)) public hasClaimed;
    mapping(uint256 => mapping(address => bool)) public refunded;
    mapping(uint256 => mapping(address => uint256)) public paidAmount;

    // token allowlist and per-token minimums
    mapping(address => bool) public acceptedTokens;
    mapping(address => uint256) public minEntryByToken;
    mapping(address => uint8) public tokenDecimals;

    address public adminRecipient;
    uint96 public adminFeeBps; // max 100%
    uint96 public maxWinnersBps; // percent of registrants eligible as winners
    uint96 public referralBps;   // portion of entry allocated to referrals
    uint96 public referrerShareBps; // portion of referralBps sent to referrer

    mapping(address => address) public referrerOf;
    mapping(address => bool) public hasParticipated;
    mapping(uint256 => mapping(address => uint256)) private _referrerRewardByQuiz; // quizId => referrer => amount
    mapping(uint256 => mapping(address => uint256)) private _referrerRewardFromReferee; // quizId => referee => amount
    mapping(uint256 => mapping(address => uint256)) private _refereeRewardByQuiz;  // quizId => referee => amount
    mapping(uint256 => uint256) public referralFundedByQuiz;
    mapping(uint256 => bool) public referralExpired;
    mapping(uint256 => mapping(address => uint256)) public paidTokenAmount;
    mapping(uint256 => mapping(address => address)) public paidWithToken;
    mapping(uint256 => address[]) private _quizTokens;
    mapping(uint256 => mapping(address => uint256)) private _tokenBalance;
    mapping(uint256 => mapping(address => uint64)) private _winnerIndex;
    mapping(uint256 => mapping(address => uint128)) private _winnerClaimedUnits;

    event QuizCreated(
        uint256 indexed quizId,
        address indexed creator,
        address indexed token,
        uint96 entryFee,
        uint48 start,
        uint48 commitDeadline,
        uint48 revealDeadline,
        uint48 claimDeadline,
        bytes32 solutionCommit
    );
    event AnswerCommitted(uint256 indexed quizId, address indexed participant, bytes32 commitment);
    event SolutionRevealed(uint256 indexed quizId, bytes32 solutionPlainHash);
    event AnswerRevealed(uint256 indexed quizId, address indexed participant, uint8 correct, uint64 revealOrder);
    event Claimed(uint256 indexed quizId, address indexed participant, uint256 amount);
    event Refunded(uint256 indexed quizId, address indexed participant, uint256 amount);
    event FundsSwept(uint256 indexed quizId, address indexed to, uint256 amount);
    event TokenAcceptanceSet(address indexed token, bool accepted, uint256 minEntry);
    event AdminFeeSet(address indexed recipient, uint96 bps);
    event MaxWinnersSet(uint96 bps);
    event ReferralConfigSet(uint96 totalBps, uint96 referrerShareBps);
    event ReferralSet(address indexed player, address indexed referrer);
    event ReferralRewardRecorded(
        uint256 indexed quizId,
        address indexed token,
        address indexed referrer,
        address referee,
        uint256 referrerAmount,
        uint256 refereeAmount
    );
    event ReferralRewardClaimed(address indexed account, address indexed token, uint256 amount, address to);
    event ReferralRewardsExpired(uint256 indexed quizId, uint256 forfeitedUnits, address indexed executor);
    event Registered(uint256 indexed quizId, address indexed participant, uint256 amount);
    event AdminFeeCharged(uint256 indexed quizId, uint256 feeUnits, uint256 referralHoldbackUnits, uint256 adminNetUnits);
    event WinnersFinalized(uint256 indexed quizId, uint64 winnersAssigned);
    event AdminFundsWithdrawn(uint256 indexed quizId, address indexed to, uint256 baseUnits);

    // ---------------------
    // Initializer / Upgrade
    // ---------------------

    constructor() {
        _disableInitializers();
    }

    // Lightweight role system - mapping instead of AccessControl to save bytecode
    mapping(address => bool) public isQuizAdmin;
    
    event QuizAdminGranted(address indexed account);
    event QuizAdminRevoked(address indexed account);
    
    modifier onlyQuizAdmin() {
        if (!isQuizAdmin[_msgSender()]) revert CQErr(48);
        _;
    }

    function initialize(address _adminRecipient, uint96 _adminFeeBps) public initializer {
        if (_adminRecipient == address(0)) revert CQErr(17);
        if (_adminFeeBps > 10000) revert CQErr(18);
        __UUPSUpgradeable_init();
        __Ownable_init(_msgSender());
        __Pausable_init();
        __ReentrancyGuard_init();
        
        // Grant deployer quiz admin role
        isQuizAdmin[_msgSender()] = true;
        
        adminRecipient = _adminRecipient;
        adminFeeBps = _adminFeeBps;
        maxWinnersBps = 2300; // default 23%
        referralBps = 300; // 3% of entry
        referrerShareBps = 300; // default 100% to referrer
        if (_adminFeeBps < referralBps) revert CQErr(19);
    }

    function _authorizeUpgrade(address newImplementation) internal override onlyOwner {}

    // ------
    // Admin
    // ------

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    function setAcceptedToken(address token, bool accepted, uint256 minEntry) external onlyOwner {
        if (token == address(0)) revert CQErr(8);
        acceptedTokens[token] = accepted;
        minEntryByToken[token] = minEntry;
        if (accepted) {
            uint8 dec = uint8(IERC20Metadata(token).decimals());
            if (dec < BASE_DECIMALS || dec > 36) revert CQErr(38);
            tokenDecimals[token] = dec;
        }
        // Keep tokenDecimals intact when disabling to allow existing balances to be claimed
        emit TokenAcceptanceSet(token, accepted, minEntry);
    }

    function setAdminFee(address recipient, uint96 bps) external onlyOwner {
        if (recipient == address(0)) revert CQErr(17);
        if (bps > 10000) revert CQErr(18);
        if (referralBps > bps) revert CQErr(19);
        adminRecipient = recipient;
        adminFeeBps = bps;
        emit AdminFeeSet(recipient, bps);
    }

    function setMaxWinnersBps(uint96 bps) external onlyOwner {
        if (bps == 0 || bps > 10000) revert CQErr(18);
        maxWinnersBps = bps;
        emit MaxWinnersSet(bps);
    }

    function setReferralConfig(uint96 totalBps, uint96 _referrerShareBps) external onlyOwner {
        if (totalBps > adminFeeBps) revert CQErr(19);
        if (_referrerShareBps > totalBps) revert CQErr(20);
        referralBps = totalBps;
        referrerShareBps = _referrerShareBps;
        emit ReferralConfigSet(totalBps, _referrerShareBps);
    }

    // Role management: Owner can grant/revoke quiz admin role
    function grantQuizAdmin(address account) external onlyOwner {
        isQuizAdmin[account] = true;
        emit QuizAdminGranted(account);
    }

    function revokeQuizAdmin(address account) external onlyOwner {
        isQuizAdmin[account] = false;
        emit QuizAdminRevoked(account);
    }

    function withdrawAvailable(uint256 quizId, address to) external nonReentrant onlyOwner {
        Quiz storage q = quizzes[quizId];
        if (q.creator == address(0)) revert CQErr(12);
        address receiver = to == address(0) ? adminRecipient : to;
        if (receiver == address(0)) revert CQErr(17);
        if (block.timestamp <= q.claimDeadline) revert CQErr(6);
        _autoFinalize(quizId, q);

        uint256 withdrawUnits = _availableAdminUnits(quizId, q);
        if (withdrawUnits == 0) revert CQErr(35);

        _distributeFromPool(quizId, q, receiver, withdrawUnits);
        emit AdminFundsWithdrawn(quizId, receiver, withdrawUnits);
    }

    // ------
    // Create
    // ------

    function createQuiz(
        address token,
        uint96 entryFee,
        uint48 start,
        uint48 commitDeadline,
        uint48 revealDeadline,
        uint48 claimDeadline,
        bytes32[] calldata questionCommits
    ) external whenNotPaused onlyQuizAdmin returns (uint256 quizId) {
        if (!acceptedTokens[token]) revert CQErr(1);
        if (entryFee == 0 || entryFee < minEntryByToken[token]) revert CQErr(2);
        uint256 qCount = questionCommits.length;
        if (qCount == 0 || qCount > MAX_QUESTIONS) revert CQErr(43);
        uint48 nowTs = uint48(block.timestamp);
        uint8 tokenDec = tokenDecimals[token];
        if (start == 0) {
            start = nowTs + REGISTER_CUTOFF;
        }
        if (start < nowTs + REGISTER_CUTOFF) revert CQErr(3);
        if (commitDeadline <= start) revert CQErr(4);
        if (revealDeadline <= commitDeadline) revert CQErr(5);
        if (claimDeadline <= revealDeadline) revert CQErr(6);

        quizId = ++quizCount;
        Quiz storage q = quizzes[quizId];
        q.creator = _msgSender();
        q.token = token;
        q.adminRecipient = adminRecipient;
        q.entryFee = uint96(_toUnits(entryFee, tokenDec, BASE_DECIMALS));
        q.adminFeeBps = adminFeeBps;
        q.maxWinnersBps = maxWinnersBps;
        q.baseDecimals = BASE_DECIMALS;
        // casting to uint8 is safe because MAX_QUESTIONS bounds qCount <= 10
        // forge-lint: disable-next-line(unsafe-typecast)
        q.questionCount = uint8(qCount);
        q.start = start;
        q.commitDeadline = commitDeadline;
        q.revealDeadline = revealDeadline;
        q.claimDeadline = claimDeadline;
        bytes32 aggregate;
        for (uint256 i = 0; i < qCount; ) {
            bytes32 commitHash = questionCommits[i];
            if (commitHash == bytes32(0)) revert CQErr(7);
            q.questionCommits[i] = commitHash;
            aggregate = keccak256(abi.encodePacked(aggregate, commitHash));
            unchecked { ++i; }
        }

        emit QuizCreated(quizId, _msgSender(), token, entryFee, start, commitDeadline, revealDeadline, claimDeadline, aggregate);
    }

    // --------
    // Registration (prepay) before start - REGISTER_CUTOFF
    // --------

    function register(uint256 quizId) public nonReentrant whenNotPaused {
        Quiz storage q = quizzes[quizId];
        _register(q, quizId, _msgSender(), address(0), q.token);
    }

    function registerWithToken(uint256 quizId, address paymentToken) external nonReentrant whenNotPaused {
        Quiz storage q = quizzes[quizId];
        _register(q, quizId, _msgSender(), address(0), paymentToken);
    }

    function registerWithReferrer(uint256 quizId, address referrer) external nonReentrant whenNotPaused {
        Quiz storage q = quizzes[quizId];
        _register(q, quizId, _msgSender(), referrer, q.token);
    }

    function registerWithTokenAndReferrer(uint256 quizId, address paymentToken, address referrer)
        external
        nonReentrant
        whenNotPaused
    {
        Quiz storage q = quizzes[quizId];
        _register(q, quizId, _msgSender(), referrer, paymentToken);
    }

    function registerWithPermit(
        uint256 quizId,
        uint256 permitDeadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) public nonReentrant whenNotPaused {
        address sender = _msgSender();
        Quiz storage q = quizzes[quizId];
        IERC20Permit(q.token).permit(sender, address(this), _fromUnits(q.entryFee, tokenDecimals[q.token], q.baseDecimals), permitDeadline, v, r, s);
        _register(q, quizId, sender, address(0), q.token);
    }

    function registerWithPermitAndReferrer(
        uint256 quizId,
        uint256 permitDeadline,
        uint8 v,
        bytes32 r,
        bytes32 s,
        address referrer
    ) external nonReentrant whenNotPaused {
        address sender = _msgSender();
        Quiz storage q = quizzes[quizId];
        IERC20Permit(q.token).permit(sender, address(this), _fromUnits(q.entryFee, tokenDecimals[q.token], q.baseDecimals), permitDeadline, v, r, s);
        _register(q, quizId, sender, referrer, q.token);
    }

    // --------
    // Commit (requires prior registration)
    // --------

    function commitAnswer(uint256 quizId, bytes32 commitment) public nonReentrant whenNotPaused {
        Quiz storage q = quizzes[quizId];
        _commitAnswerCore(q, quizId, _msgSender(), commitment);
    }

    function commitAnswerWithPermit(
        uint256 quizId,
        bytes32 commitment,
        uint256 permitDeadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external nonReentrant whenNotPaused {
        address sender = _msgSender();
        // Backwards compatibility: if not registered yet, register via permit, then commit
        Quiz storage q = quizzes[quizId];
        if (paidAmount[quizId][sender] == 0) {
            uint256 permitAmount = _fromUnits(q.entryFee, tokenDecimals[q.token], q.baseDecimals);
            IERC20Permit(q.token).permit(sender, address(this), permitAmount, permitDeadline, v, r, s);
            _register(q, quizId, sender, address(0), q.token);
        }
        _commitAnswerCore(q, quizId, sender, commitment);
    }

    function _commitAnswerCore(Quiz storage q, uint256 quizId, address sender, bytes32 commitment) internal {
        if (q.creator == address(0)) revert CQErr(12);
        uint256 ts = block.timestamp;
        if (ts < q.start || ts > q.commitDeadline) revert CQErr(13);
        if (_liveRegistrations(q) < MIN_PARTICIPANTS) revert CQErr(49);
        if (hasCommitted[quizId][sender]) revert CQErr(14);
        if (commitment == bytes32(0)) revert CQErr(15);
        if (paidAmount[quizId][sender] != q.entryFee) revert CQErr(16);

        hasCommitted[quizId][sender] = true;
        commitments[quizId][sender] = commitment;
        emit AnswerCommitted(quizId, sender, commitment);
    }

    function _handleReferralAccrual(Quiz storage q, uint256 quizId, address account, address paymentToken) internal {
        if (referralBps == 0) return;
        address ref = referrerOf[account];
        if (ref == address(0)) return;

        uint256 totalReward = (uint256(q.entryFee) * uint256(referralBps)) / 10000;
        if (totalReward == 0) return;

        uint256 referrerPortion = (totalReward * uint256(referrerShareBps)) / uint256(referralBps);
        uint256 refereePortion = totalReward - referrerPortion;

        if (referrerPortion > 0) {
            _referrerRewardByQuiz[quizId][ref] += referrerPortion;
            _referrerRewardFromReferee[quizId][account] += referrerPortion;
        }
        if (refereePortion > 0) {
            _refereeRewardByQuiz[quizId][account] += refereePortion;
        }
        // casting to uint128 is safe because referralAccrued is maintained as uint128 units
        // forge-lint: disable-next-line(unsafe-typecast)
        q.referralAccrued += uint128(totalReward);

        emit ReferralRewardRecorded(quizId, paymentToken, ref, account, referrerPortion, refereePortion);
    }

    function _register(
        Quiz storage q,
        uint256 quizId,
        address account,
        address potentialReferrer,
        address paymentToken
    ) internal {
        if (q.creator == address(0)) revert CQErr(12);
        if (paymentToken == address(0)) revert CQErr(8);
        if (!acceptedTokens[paymentToken]) revert CQErr(1);
        if (block.timestamp + REGISTER_CUTOFF > uint256(q.start)) revert CQErr(9);
        if (paidAmount[quizId][account] != 0) revert CQErr(10);
        if (q.registeredCount >= MAX_PARTICIPANTS) revert CQErr(47);

        uint8 tokenDec = tokenDecimals[paymentToken];

        uint256 tokenAmount = _fromUnits(q.entryFee, tokenDec, q.baseDecimals);
        if (tokenAmount < minEntryByToken[paymentToken]) revert CQErr(2);
        uint256 delta = _pullPayment(paymentToken, account, tokenAmount);

        paidAmount[quizId][account] = q.entryFee;
        paidTokenAmount[quizId][account] = delta;
        paidWithToken[quizId][account] = paymentToken;

        q.totalCommitted += uint128(q.entryFee);
        q.registeredCount += 1;
        if (!q.activeCountInitialized) {
            q.activeCountInitialized = true;
            q.activeRegistrations = q.registeredCount;
        } else {
            q.activeRegistrations += 1;
        }
        emit Registered(quizId, account, q.entryFee);

        _tokenBalance[quizId][paymentToken] += delta;
        _addQuizToken(quizId, paymentToken);

        if (!hasParticipated[account]) {
            hasParticipated[account] = true;
        }

        _assignReferrer(account, potentialReferrer);
        _handleReferralAccrual(q, quizId, account, paymentToken);
    }

    function _pullPayment(address tokenAddr, address payer, uint256 amount) internal returns (uint256 delta) {
        IERC20 token = IERC20(tokenAddr);
        uint256 beforeBal = token.balanceOf(address(this));
        token.safeTransferFrom(payer, address(this), amount);
        delta = token.balanceOf(address(this)) - beforeBal;
        if (delta != amount) revert CQErr(11);
    }

    function _assignReferrer(address player, address potentialReferrer) internal {
        if (potentialReferrer == address(0) || referrerOf[player] != address(0)) {
            return;
        }
        if (potentialReferrer == player) revert CQErr(21);
        if (!hasParticipated[potentialReferrer]) revert CQErr(22);
        referrerOf[player] = potentialReferrer;
        emit ReferralSet(player, potentialReferrer);
    }

    function _maxEligibleWinners(Quiz storage q) internal view returns (uint64) {
        uint64 registrants = _liveRegistrations(q);
        if (registrants == 0) {
            return 0;
        }
        uint256 raw = (uint256(registrants) * uint256(q.maxWinnersBps)) / 10000;
        if (raw == 0) {
            raw = 1;
        }
        if (raw > type(uint64).max) {
            raw = type(uint64).max;
        }
        // casting to uint64 is safe because raw is explicitly bounded to <= type(uint64).max above
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint64(raw);
    }

    // --------
    // Reveal
    // --------

    function revealSolution(uint256 quizId, string[] calldata answers, bytes32[] calldata salts) external whenNotPaused {
        Quiz storage q = quizzes[quizId];
        address sender = _msgSender();
        if (sender != q.creator && sender != owner()) revert CQErr(23);
        if (block.timestamp <= q.commitDeadline || block.timestamp > q.revealDeadline) revert CQErr(13);
        if (q.solutionRevealed) revert CQErr(24);
        uint8 qCount = q.questionCount;
        if (answers.length != qCount || salts.length != qCount) revert CQErr(44);
        bytes32 aggregate;
        for (uint256 i = 0; i < qCount; ) {
            bytes32 expected = q.questionCommits[i];
            // keep the high-level abi.encodePacked version for clarity; gas impact is negligible here
            // forge-lint: disable-next-line(asm-keccak256)
            bytes32 provided = keccak256(abi.encodePacked(answers[i], salts[i]));
            if (provided != expected) revert CQErr(25);
            // readability trumps the minor inline assembly gain in this hot path
            // forge-lint: disable-next-line(asm-keccak256)
            bytes32 plain = keccak256(bytes(answers[i]));
            q.questionPlainHashes[i] = plain;
            aggregate = keccak256(abi.encodePacked(aggregate, plain));
            unchecked { ++i; }
        }
        q.solutionPlainHash = aggregate;
        q.solutionRevealed = true;
        emit SolutionRevealed(quizId, q.solutionPlainHash);
    }

    function revealAnswer(uint256 quizId, string[] calldata answers, bytes32 salt) external whenNotPaused {
        Quiz storage q = quizzes[quizId];
        address sender = _msgSender();
        if (!q.solutionRevealed) revert CQErr(26);
        if (block.timestamp <= q.commitDeadline || block.timestamp > q.revealDeadline) revert CQErr(13);
        if (!hasCommitted[quizId][sender]) revert CQErr(16);
        if (hasRevealed[quizId][sender]) revert CQErr(39);
        if (answers.length != q.questionCount) revert CQErr(44);
        // keep the structured abi.encode to match commitments produced elsewhere
        // forge-lint: disable-next-line(asm-keccak256)
        bytes32 commitCheck = keccak256(abi.encode(answers, salt));
        if (commitCheck != commitments[quizId][sender]) revert CQErr(25);

        hasRevealed[quizId][sender] = true;
        uint8 score;
        for (uint256 i = 0; i < answers.length; ) {
            if (keccak256(bytes(answers[i])) == q.questionPlainHashes[i]) {
                score += 1;
            }
            unchecked { ++i; }
        }
        correctAnswers[quizId][sender] = score;
        answerPlainHash[quizId][sender] = q.solutionPlainHash; // retained for compatibility
        q.revealCount += 1;
        uint64 order = q.revealCount;
        _revealOrder[quizId][sender] = order;
        _revealers[quizId].push(sender);
        emit AnswerRevealed(quizId, sender, score, order);
    }

    // -------
    // Claim
    // -------

    function finalizeWinners(uint256 quizId) public {
        Quiz storage q = quizzes[quizId];
        _finalizeWinners(quizId, q);
    }

    function _finalizeWinners(uint256 quizId, Quiz storage q) internal {
        if (!q.solutionRevealed) revert CQErr(26);
        if (block.timestamp <= q.revealDeadline) revert CQErr(13);
        if (q.winnersFinalized) revert CQErr(41);
        _assignWinners(quizId, q);
    }

    function _autoFinalize(uint256 quizId, Quiz storage q) internal {
        if (!q.winnersFinalized) {
            if (!q.solutionRevealed) revert CQErr(26);
            if (block.timestamp <= q.revealDeadline) revert CQErr(13);
            _assignWinners(quizId, q);
        }
    }

    function _assignWinners(uint256 quizId, Quiz storage q) internal {
        uint64 eligible = _maxEligibleWinners(q);
        address[] storage revealers = _revealers[quizId];
        uint256 len = revealers.length;
        uint64 assigned;
        if (eligible != 0 && len != 0) {
            uint8 maxScore = q.questionCount;
            for (uint8 score = maxScore; ; ) {
                for (uint256 i = 0; i < len && assigned < eligible; ) {
                    address player = revealers[i];
                    if (!isWinner[quizId][player] && correctAnswers[quizId][player] == score) {
                        isWinner[quizId][player] = true;
                        assigned += 1;
                    }
                    unchecked { ++i; }
                }
                if (assigned >= eligible || score == 0) {
                    break;
                }
                unchecked { --score; }
            }
        }
        q.winnersCount = assigned;
        q.winnersFinalized = true;
        emit WinnersFinalized(quizId, assigned);
    }

    function _prepareClaim(uint256 quizId, Quiz storage q, address account)
        internal
        returns (uint256 remainingShare, uint256 alreadyClaimed, uint256 totalShare)
    {
        if (!q.solutionRevealed) revert CQErr(26);
        if (block.timestamp <= q.revealDeadline) revert CQErr(6);
        _autoFinalize(quizId, q);
        if (!isWinner[quizId][account]) revert CQErr(27);

        _chargeAdminFeeIfNeeded(quizId, q);

        uint256 netPool = uint256(q.totalCommitted) - uint256(q.adminFeeAmount);
        uint256 winners = uint256(q.winnersCount);
        if (winners == 0) revert CQErr(28);
        uint64 index = _winnerIndex[quizId][account];
        if (index == 0) {
            q.claimedCount += 1;
            index = uint64(q.claimedCount);
            _winnerIndex[quizId][account] = index;
        }

        uint256 baseShare = netPool / winners;
        uint256 remainder = netPool % winners;
        totalShare = baseShare + (index <= remainder ? 1 : 0);

        uint256 perWinnerCap = uint256(q.entryFee) * 3;
        if (totalShare > perWinnerCap) {
            totalShare = perWinnerCap;
        }

        alreadyClaimed = _winnerClaimedUnits[quizId][account];
        if (alreadyClaimed >= totalShare) revert CQErr(31);
        remainingShare = totalShare - alreadyClaimed;
    }

    function _finalizeClaim(
        uint256 quizId,
        Quiz storage q,
        address account,
        uint256 alreadyClaimed,
        uint256 totalShare,
        uint256 payoutUnits
    ) internal {
        // casting to uint128 is safe because winner accounting accumulators are stored as uint128 in state
        // forge-lint: disable-next-line(unsafe-typecast)
        _winnerClaimedUnits[quizId][account] = uint128(alreadyClaimed + payoutUnits);
        // casting to uint128 is safe because claimedOut is already a uint128 that only grows by payoutUnits
        // forge-lint: disable-next-line(unsafe-typecast)
        q.claimedOut += uint128(payoutUnits);
        if (_winnerClaimedUnits[quizId][account] == totalShare) {
            hasClaimed[quizId][account] = true;
        }
    }

    function claim(uint256 quizId, address payoutToken, address to) external nonReentrant whenNotPaused {
        address sender = _msgSender();
        Quiz storage q = quizzes[quizId];
        (uint256 remainingShare, uint256 alreadyClaimed, uint256 totalShare) =
            _prepareClaim(quizId, q, sender);

        if (payoutToken == address(0)) revert CQErr(29);
        uint8 payoutDec = tokenDecimals[payoutToken];
        if (payoutDec == 0) revert CQErr(29);
        uint256 availableUnits = _toUnits(_tokenBalance[quizId][payoutToken], payoutDec, q.baseDecimals);
        if (availableUnits == 0) revert CQErr(30);
        uint256 payoutUnits = remainingShare <= availableUnits ? remainingShare : availableUnits;
        uint256 payoutAmount = _fromUnits(payoutUnits, payoutDec, q.baseDecimals);
        if (payoutAmount == 0) revert CQErr(30);

        _tokenBalance[quizId][payoutToken] -= payoutAmount;
        _finalizeClaim(quizId, q, sender, alreadyClaimed, totalShare, payoutUnits);

        address receiver = to == address(0) ? sender : to;
        IERC20(payoutToken).safeTransfer(receiver, payoutAmount);
        emit Claimed(quizId, sender, payoutAmount);
    }

    function claimAuto(uint256 quizId, address to) external nonReentrant whenNotPaused {
        address sender = _msgSender();
        Quiz storage q = quizzes[quizId];
        (uint256 remainingShare, uint256 alreadyClaimed, uint256 totalShare) =
            _prepareClaim(quizId, q, sender);

        uint256 poolUnits = _poolUnits(quizId, q);
        if (poolUnits < remainingShare) revert CQErr(36);

        address receiver = to == address(0) ? sender : to;
        _distributeAndLog(quizId, q, receiver, remainingShare, sender, false);

        _finalizeClaim(quizId, q, sender, alreadyClaimed, totalShare, remainingShare);
    }

    function _chargeAdminFeeIfNeeded(uint256 quizId, Quiz storage q) internal {
        uint128 adminNet = _ensureAdminAccounting(quizId, q);
        if (adminNet > 0 && q.adminRecipient != address(0)) {
            _distributeFromPool(quizId, q, q.adminRecipient, adminNet);
        }
    }

    function _rollbackReferralRewards(Quiz storage q, uint256 quizId, address account) internal {
        address ref = referrerOf[account];
        uint256 referrerAmount = ref == address(0) ? 0 : _referrerRewardFromReferee[quizId][account];
        if (referrerAmount > 0) {
            _referrerRewardByQuiz[quizId][ref] -= referrerAmount;
            _referrerRewardFromReferee[quizId][account] = 0;
            if (q.referralAccrued >= referrerAmount) {
                // casting to uint128 is safe because referralAccrued is a uint128 accumulator >= referrerAmount
                // forge-lint: disable-next-line(unsafe-typecast)
                q.referralAccrued -= uint128(referrerAmount);
            } else {
                q.referralAccrued = 0;
            }
            if (referralFundedByQuiz[quizId] >= referrerAmount) {
                referralFundedByQuiz[quizId] -= referrerAmount;
            }
        }

        uint256 refereeAmount = _refereeRewardByQuiz[quizId][account];
        if (refereeAmount > 0) {
            _refereeRewardByQuiz[quizId][account] = 0;
            if (q.referralAccrued >= refereeAmount) {
                // casting to uint128 is safe because referralAccrued is a uint128 accumulator >= refereeAmount
                // forge-lint: disable-next-line(unsafe-typecast)
                q.referralAccrued -= uint128(refereeAmount);
            } else {
                q.referralAccrued = 0;
            }
            if (referralFundedByQuiz[quizId] >= refereeAmount) {
                referralFundedByQuiz[quizId] -= refereeAmount;
            }
        }
    }

    // -------
    // Refund
    // -------

    function refund(uint256 quizId, address to) external nonReentrant {
        Quiz storage q = quizzes[quizId];
        address sender = _msgSender();
        uint64 liveCount = _liveRegistrations(q);
        bool underfilled = liveCount < MIN_PARTICIPANTS && block.timestamp > q.start;
        bool revealTimedOutWithoutSolution = !q.solutionRevealed && block.timestamp > q.revealDeadline;
        bool noWinnersFinalized = q.winnersFinalized && q.winnersCount == 0;
        if (!(underfilled || revealTimedOutWithoutSolution || noWinnersFinalized)) revert CQErr(13);
        if (refunded[quizId][sender]) revert CQErr(40);
        uint256 amountUnits = paidAmount[quizId][sender];
        if (amountUnits == 0) revert CQErr(45);
        _rollbackReferralRewards(q, quizId, sender);
        refunded[quizId][sender] = true;
        // reduce the pool accounting
        // casting to uint128 is safe because totalCommitted is a uint128 pool balance tracked in same units
        // forge-lint: disable-next-line(unsafe-typecast)
        q.totalCommitted -= uint128(amountUnits);
        if (!q.activeCountInitialized) {
            q.activeCountInitialized = true;
            if (q.registeredCount > 0) {
                q.activeRegistrations = q.registeredCount - 1;
            }
        } else if (q.activeRegistrations > 0) {
            q.activeRegistrations -= 1;
        }
        address payToken = paidWithToken[quizId][sender];
        uint256 tokenAmount = paidTokenAmount[quizId][sender];
        paidWithToken[quizId][sender] = address(0);
        paidTokenAmount[quizId][sender] = 0;
        paidAmount[quizId][sender] = 0;
        if (tokenAmount > 0) {
            _tokenBalance[quizId][payToken] -= tokenAmount;
            address receiver = to == address(0) ? sender : to;
            IERC20(payToken).safeTransfer(receiver, tokenAmount);
            emit Refunded(quizId, sender, tokenAmount);
        }
    }

    // -------
    // Sweep
    // -------

    function _liveRegistrations(Quiz storage q) internal view returns (uint64) {
        if (!q.activeCountInitialized) {
            return q.registeredCount;
        }
        return q.activeRegistrations;
    }

    function sweepUnclaimed(uint256 quizId, address to) external nonReentrant {
        Quiz storage q = quizzes[quizId];
        address sender = _msgSender();
        if (sender != q.creator && sender != owner()) revert CQErr(23);
        if (block.timestamp <= q.claimDeadline) revert CQErr(6);
        if (!q.solutionRevealed) revert CQErr(26);
        _autoFinalize(quizId, q);

        _chargeAdminFeeIfNeeded(quizId, q);

        // CRITICAL: Do not sweep while referral liabilities remain
        if (referralFundedByQuiz[quizId] != 0) revert CQErr(34);

        uint256 leftoverUnits = uint256(q.totalCommitted) - uint256(q.adminFeeAmount) - uint256(q.claimedOut);
        if (leftoverUnits == 0) revert CQErr(35);
        address receiver = to == address(0) ? q.adminRecipient : to;
        uint256 tokensLen = _quizTokens[quizId].length;
        uint256 sweptUnits;
        for (uint256 i = 0; i < tokensLen; ) {
            address t = _quizTokens[quizId][i];
            uint256 balance = _tokenBalance[quizId][t];
            if (balance != 0) {
                _tokenBalance[quizId][t] = 0;
                sweptUnits += _toUnits(balance, tokenDecimals[t], q.baseDecimals);
                IERC20(t).safeTransfer(receiver, balance);
            }
            unchecked { ++i; }
        }
        // casting to uint128 is safe because claimedOut uses uint128 storage and sweptUnits is derived from it
        // forge-lint: disable-next-line(unsafe-typecast)
        q.claimedOut += uint128(sweptUnits);
        emit FundsSwept(quizId, receiver, sweptUnits);
    }

    uint256 public constant MAX_REFERRAL_CLAIMS = 32;

    function claimReferralRewards(uint256[] calldata quizIds, address payoutToken, address to) external nonReentrant {
        uint256 len = quizIds.length;
        if (len == 0 || len > MAX_REFERRAL_CLAIMS) revert CQErr(32);
        if (payoutToken == address(0)) revert CQErr(29);
        uint8 payoutDec = tokenDecimals[payoutToken];
        if (payoutDec == 0) revert CQErr(29);
        address sender = _msgSender();
        address receiver = to == address(0) ? sender : to;
        uint256 totalPayout;

        for (uint256 i = 0; i < len; ) {
            totalPayout += _claimReferralPayout(quizIds[i], sender, receiver, payoutToken, payoutDec, false);
            unchecked { ++i; }
        }

        if (totalPayout == 0) revert CQErr(35);
        IERC20(payoutToken).safeTransfer(receiver, totalPayout);
        emit ReferralRewardClaimed(sender, payoutToken, totalPayout, receiver);
    }

    function claimReferralRewardsAuto(uint256[] calldata quizIds, address to) external nonReentrant {
        uint256 len = quizIds.length;
        if (len == 0 || len > MAX_REFERRAL_CLAIMS) revert CQErr(32);
        address sender = _msgSender();
        address receiver = to == address(0) ? sender : to;

        for (uint256 i = 0; i < len; ) {
            _claimReferralPayout(quizIds[i], sender, receiver, address(0), 0, true);
            unchecked { ++i; }
        }
    }

    function expireReferralRewards(uint256 quizId) external whenNotPaused {
        Quiz storage q = quizzes[quizId];
        if (q.creator == address(0)) revert CQErr(12);
        if (referralExpired[quizId]) revert CQErr(50);
        uint256 expiry = uint256(q.claimDeadline) + uint256(REFERRAL_EXPIRE_DELAY);
        if (block.timestamp <= expiry) revert CQErr(33);

        _chargeAdminFeeIfNeeded(quizId, q);
        uint256 pendingUnits = referralFundedByQuiz[quizId];
        if (pendingUnits == 0) revert CQErr(35);

        referralFundedByQuiz[quizId] = 0;
        referralExpired[quizId] = true;
        emit ReferralRewardsExpired(quizId, pendingUnits, _msgSender());
    }

    function _claimReferralPayout(
        uint256 quizId,
        address sender,
        address receiver,
        address payoutToken,
        uint8 payoutDec,
        bool autoMode
    ) internal returns (uint256 manualPayout) {
        Quiz storage q = quizzes[quizId];
        if (q.creator == address(0)) revert CQErr(12);
        if (block.timestamp <= q.claimDeadline) revert CQErr(33);
        if (referralExpired[quizId]) revert CQErr(50);
        _chargeAdminFeeIfNeeded(quizId, q);

        uint256 refAmount = _referrerRewardByQuiz[quizId][sender];
        uint256 refereeAmount = _refereeRewardByQuiz[quizId][sender];
        uint256 dueUnits = refAmount + refereeAmount;
        if (dueUnits == 0) {
            return 0;
        }
        if (referralFundedByQuiz[quizId] < dueUnits) revert CQErr(36);

        if (autoMode) {
            _distributeAndLog(quizId, q, receiver, dueUnits, sender, true);
        } else {
            uint256 payoutAmount = _fromUnits(dueUnits, payoutDec, q.baseDecimals);
            if (_tokenBalance[quizId][payoutToken] < payoutAmount) revert CQErr(30);
            _tokenBalance[quizId][payoutToken] -= payoutAmount;
            manualPayout = payoutAmount;
        }

        referralFundedByQuiz[quizId] -= dueUnits;
        if (refAmount > 0) {
            _referrerRewardByQuiz[quizId][sender] = 0;
        }
        if (refereeAmount > 0) {
            _refereeRewardByQuiz[quizId][sender] = 0;
        }
    }

    function _distributeAndLog(
        uint256 quizId,
        Quiz storage q,
        address receiver,
        uint256 targetUnits,
        address actor,
        bool referralMode
    ) internal {
        address[] storage tokens = _quizTokens[quizId];
        uint256 tokensLen = tokens.length;
        uint256[MAX_TOKENS_PER_QUIZ] memory balancesBefore;
        for (uint256 j = 0; j < tokensLen; ) {
            balancesBefore[j] = _tokenBalance[quizId][tokens[j]];
            unchecked { ++j; }
        }

        _distributeFromPool(quizId, q, receiver, targetUnits);

        for (uint256 j = 0; j < tokensLen; ) {
            address t = tokens[j];
            uint256 beforeBal = balancesBefore[j];
            uint256 afterBal = _tokenBalance[quizId][t];
            if (beforeBal > afterBal) {
                uint256 paid = beforeBal - afterBal;
                if (referralMode) {
                    emit ReferralRewardClaimed(actor, t, paid, receiver);
                } else {
                    emit Claimed(quizId, actor, paid);
                }
            }
            unchecked { ++j; }
        }
    }

    // -------
    // Views
    // -------

    function referralRewards(uint256 quizId, address account) external view returns (uint256 asReferrer, uint256 asReferee) {
        asReferrer = _referrerRewardByQuiz[quizId][account];
        asReferee = _refereeRewardByQuiz[quizId][account];
    }

    function claimable(uint256 quizId, address account) external view returns (uint256) {
        Quiz storage q = quizzes[quizId];
        if (!q.solutionRevealed) return 0;
        if (block.timestamp <= q.revealDeadline) return 0;
        if (!q.winnersFinalized) return 0;
        if (!isWinner[quizId][account]) return 0;
        uint256 fee = q.adminFeeCharged
            ? q.adminFeeAmount
            : (uint256(q.totalCommitted) * uint256(q.adminFeeBps)) / 10000;
        uint256 netPool = uint256(q.totalCommitted) - fee;
        uint256 winners = uint256(q.winnersCount);
        if (winners == 0) return 0;

        uint64 index = _winnerIndex[quizId][account];
        if (index == 0) {
            index = uint64(uint256(q.claimedCount) + 1);
        }

        uint256 baseShare = netPool / winners;
        uint256 remainder = netPool % winners;
        uint256 totalShare = baseShare + (index <= remainder ? 1 : 0);
        uint256 perWinnerCap = uint256(q.entryFee) * 3;
        if (totalShare > perWinnerCap) {
            totalShare = perWinnerCap;
        }

        uint256 alreadyClaimed = _winnerClaimedUnits[quizId][account];
        if (alreadyClaimed >= totalShare) {
            return 0;
        }
        return totalShare - alreadyClaimed;
    }

    function quizTokens(uint256 quizId) external view returns (address[] memory) {
        return _quizTokens[quizId];
    }

    function poolBalanceOf(uint256 quizId, address token) external view returns (uint256 rawBalance, uint256 baseUnits) {
        rawBalance = _tokenBalance[quizId][token];
        uint8 dec = tokenDecimals[token];
        baseUnits = (dec == 0) ? 0 : _toUnits(rawBalance, dec, quizzes[quizId].baseDecimals);
    }

    function userPaymentDetails(uint256 quizId, address account)
        external view returns (address token, uint256 rawAmount, uint256 baseUnits)
    {
        token = paidWithToken[quizId][account];
        rawAmount = paidTokenAmount[quizId][account];
        baseUnits = paidAmount[quizId][account];
    }

    function _availableAdminUnits(uint256 quizId, Quiz storage q) internal returns (uint256) {
        _ensureAdminAccounting(quizId, q);
        uint256 poolUnits = _poolUnits(quizId, q);
        uint256 reserved = _winnerOutstandingUnits(q) + referralFundedByQuiz[quizId];
        if (poolUnits <= reserved) {
            return 0;
        }
        return poolUnits - reserved;
    }

    function _addQuizToken(uint256 quizId, address token) internal {
        address[] storage list = _quizTokens[quizId];
        for (uint256 i = 0; i < list.length; ) {
            if (list[i] == token) {
                return;
            }
            unchecked { ++i; }
        }
        if (list.length >= MAX_TOKENS_PER_QUIZ) revert CQErr(42);
        list.push(token);
    }

    function _ensureAdminAccounting(uint256 quizId, Quiz storage q) internal returns (uint128 adminNetUnits) {
        if (!q.adminFeeCharged) {
            uint128 fee = uint128((uint256(q.totalCommitted) * uint256(q.adminFeeBps)) / 10000);
            q.adminFeeAmount = fee;
            q.adminFeeCharged = true;
            uint128 referralHoldback = q.referralAccrued;
            if (referralHoldback > fee) {
                referralHoldback = fee;
            }
            referralFundedByQuiz[quizId] = referralHoldback;
            adminNetUnits = fee - referralHoldback;
            emit AdminFeeCharged(quizId, fee, referralHoldback, adminNetUnits);
        }
    }

    function _poolUnits(uint256 quizId, Quiz storage q) internal view returns (uint256 totalUnits) {
        address[] storage tokens = _quizTokens[quizId];
        uint8 baseDec = q.baseDecimals;
        for (uint256 i = 0; i < tokens.length; ) {
            address token = tokens[i];
            uint256 balance = _tokenBalance[quizId][token];
            if (balance != 0) {
                totalUnits += _toUnits(balance, tokenDecimals[token], baseDec);
            }
            unchecked { ++i; }
        }
    }

    function _snapshotPoolState(
        uint256 quizId,
        address[] storage tokens,
        uint8 baseDec
    ) internal view returns (PoolSnapshot memory snapshot) {
        // Cache balances and their base-unit equivalents to avoid recomputing conversions mid-transfer
        uint256 len = tokens.length;
        for (uint256 i = 0; i < len; ) {
            address token = tokens[i];
            uint256 balance = _tokenBalance[quizId][token];
            if (balance != 0) {
                snapshot.balances[i] = balance;
                uint256 units = _toUnits(balance, tokenDecimals[token], baseDec);
                snapshot.units[i] = units;
                snapshot.totalUnits += units;
            }
            unchecked { ++i; }
        }
    }

    function _netPoolUnits(Quiz storage q) internal view returns (uint256) {
        uint256 feeUnits = q.adminFeeCharged
            ? uint256(q.adminFeeAmount)
            : (uint256(q.totalCommitted) * uint256(q.adminFeeBps)) / 10000;
        if (feeUnits >= uint256(q.totalCommitted)) {
            return 0;
        }
        return uint256(q.totalCommitted) - feeUnits;
    }

    function _winnerOutstandingUnits(Quiz storage q) internal view returns (uint256) {
        uint256 netPool = _netPoolUnits(q);
        if (netPool == 0) {
            return 0;
        }
        if (!q.solutionRevealed || block.timestamp <= q.revealDeadline) {
            return netPool;
        }
        if (block.timestamp > q.claimDeadline) {
            return 0;
        }
        uint256 winners = uint256(q.winnersCount);
        if (winners == 0) {
            return 0;
        }

        uint256 baseShare = netPool / winners;
        uint256 remainder = netPool % winners;
        uint256 perWinnerCap = uint256(q.entryFee) * 3;
        uint256 maxShare = remainder == 0 ? baseShare : baseShare + 1;
        uint256 totalPotential;
        if (perWinnerCap >= maxShare) {
            totalPotential = netPool;
        } else if (perWinnerCap <= baseShare) {
            totalPotential = perWinnerCap * winners;
        } else {
            uint256 uncapped = winners - remainder;
            totalPotential = (uncapped * baseShare) + (remainder * perWinnerCap);
        }

        if (totalPotential <= uint256(q.claimedOut)) {
            return 0;
        }
        return totalPotential - uint256(q.claimedOut);
    }

    function _distributeFromPool(uint256 quizId, Quiz storage q, address receiver, uint256 targetUnits) internal {
        if (targetUnits == 0 || receiver == address(0)) {
            return;
        }
        address[] storage tokens = _quizTokens[quizId];
        uint8 baseDec = q.baseDecimals;
        PoolSnapshot memory snapshot = _snapshotPoolState(quizId, tokens, baseDec);
        uint256 poolUnits = snapshot.totalUnits;
        if (poolUnits < targetUnits) revert CQErr(36);
        uint256 tokensLen = tokens.length;
        uint256 distributedUnits;
        for (uint256 i = 0; i < tokensLen; ) {
            address t = tokens[i];
            uint256 balance = snapshot.balances[i];
            uint256 units = snapshot.units[i];
            if (units != 0 && balance != 0) {
                uint8 dec = tokenDecimals[t];
                uint256 payUnits = (units * targetUnits) / poolUnits;
                if (i + 1 == tokensLen) {
                    payUnits = targetUnits - distributedUnits;
                }
                if (payUnits > units) {
                    payUnits = units;
                }
                uint256 payAmount = _fromUnits(payUnits, dec, baseDec);
                if (payAmount > 0) {
                    _tokenBalance[quizId][t] = balance - payAmount;
                    IERC20(t).safeTransfer(receiver, payAmount);
                    distributedUnits += payUnits;
                }
            }
            unchecked { ++i; }
        }
        if (distributedUnits != targetUnits) revert CQErr(37);
    }

    function _toUnits(uint256 amount, uint8 tokenDec, uint8 baseDec) internal pure returns (uint256) {
        if (tokenDec == baseDec) {
            return amount;
        } else if (tokenDec > baseDec) {
            return amount / (10 ** (tokenDec - baseDec));
        } else {
            return amount * (10 ** (baseDec - tokenDec));
        }
    }

    function _fromUnits(uint256 amountUnits, uint8 tokenDec, uint8 baseDec) internal pure returns (uint256) {
        if (tokenDec == baseDec) {
            return amountUnits;
        } else if (tokenDec > baseDec) {
            return amountUnits * (10 ** (tokenDec - baseDec));
        } else {
            return amountUnits / (10 ** (baseDec - tokenDec));
        }
    }

    uint256[43] private __gap;
}
