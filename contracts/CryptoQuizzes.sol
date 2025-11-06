// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import {IERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Permit.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

contract CryptoQuizzes is Initializable, UUPSUpgradeable, OwnableUpgradeable, PausableUpgradeable, ReentrancyGuardUpgradeable {
    using SafeERC20 for IERC20;

    struct Quiz {
        address creator;            // 20
        address token;              // 20
        uint96 entryFee;            // 12
        uint32 start;               // 4
        uint32 commitDeadline;      // 4
        uint32 revealDeadline;      // 4
        uint32 claimDeadline;       // 4
        bytes32 solutionCommit;     // 32
        bytes32 solutionPlainHash;  // 32
        bool solutionRevealed;      // 1
        bool feeCharged;            // 1
        uint64 winnersCount;        // 8
        uint64 claimedCount;        // 8
        uint128 totalCommitted;     // 16
        uint128 claimedOut;         // 16
        uint128 feeAmount;          // 16
    }

    uint256 public quizCount;
    mapping(uint256 => Quiz) public quizzes;

    // quizId => participant => state
    mapping(uint256 => mapping(address => bytes32)) public commitments;
    mapping(uint256 => mapping(address => bool)) public hasCommitted;
    mapping(uint256 => mapping(address => bool)) public hasRevealed;
    mapping(uint256 => mapping(address => bytes32)) public answerPlainHash;
    mapping(uint256 => mapping(address => bool)) public isWinner;
    mapping(uint256 => mapping(address => bool)) public hasClaimed;
    mapping(uint256 => mapping(address => bool)) public refunded;
    mapping(uint256 => mapping(address => uint256)) public paidAmount;

    // token allowlist and per-token minimums
    mapping(address => bool) public acceptedTokens;
    mapping(address => uint256) public minEntryByToken;

    address public feeRecipient;
    uint96 public platformFeeBps; // max 25% (2500 bps)

    event QuizCreated(
        uint256 indexed quizId,
        address indexed creator,
        address indexed token,
        uint96 entryFee,
        uint32 start,
        uint32 commitDeadline,
        uint32 revealDeadline,
        uint32 claimDeadline,
        bytes32 solutionCommit
    );
    event AnswerCommitted(uint256 indexed quizId, address indexed participant, bytes32 commitment);
    event SolutionRevealed(uint256 indexed quizId, bytes32 solutionPlainHash);
    event AnswerRevealed(uint256 indexed quizId, address indexed participant, bool isWinner);
    event Claimed(uint256 indexed quizId, address indexed participant, uint256 amount);
    event Refunded(uint256 indexed quizId, address indexed participant, uint256 amount);
    event FundsSwept(uint256 indexed quizId, address indexed to, uint256 amount);
    event TokenAcceptanceSet(address indexed token, bool accepted, uint256 minEntry);
    event PlatformFeeSet(address indexed recipient, uint96 bps);

    // ---------------------
    // Initializer / Upgrade
    // ---------------------

    function initialize(address _feeRecipient, uint96 _platformFeeBps) public initializer {
        require(_feeRecipient != address(0), "fee recipient");
        require(_platformFeeBps <= 2500, "fee too high");
        __UUPSUpgradeable_init();
        __Ownable_init(_msgSender());
        __Pausable_init();
        __ReentrancyGuard_init();
        feeRecipient = _feeRecipient;
        platformFeeBps = _platformFeeBps;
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
        require(token != address(0), "token");
        acceptedTokens[token] = accepted;
        minEntryByToken[token] = minEntry;
        emit TokenAcceptanceSet(token, accepted, minEntry);
    }

    function setPlatformFee(address recipient, uint96 bps) external onlyOwner {
        require(recipient != address(0), "recipient");
        require(bps <= 2500, "bps");
        feeRecipient = recipient;
        platformFeeBps = bps;
        emit PlatformFeeSet(recipient, bps);
    }

    // ------
    // Create
    // ------

    function createQuiz(
        address token,
        uint96 entryFee,
        uint32 start,
        uint32 commitDeadline,
        uint32 revealDeadline,
        uint32 claimDeadline,
        bytes32 solutionCommit
    ) external whenNotPaused returns (uint256 quizId) {
        require(acceptedTokens[token], "token not accepted");
        require(entryFee >= minEntryByToken[token] && entryFee > 0, "entry");
        uint32 nowTs = uint32(block.timestamp);
        if (start == 0) start = nowTs;
        require(start >= nowTs, "start < now");
        require(commitDeadline > start, "commit time");
        require(revealDeadline > commitDeadline, "reveal time");
        require(claimDeadline > revealDeadline, "claim time");
        require(solutionCommit != bytes32(0), "solution commit");

        quizId = ++quizCount;
        Quiz storage q = quizzes[quizId];
        q.creator = _msgSender();
        q.token = token;
        q.entryFee = entryFee;
        q.start = start;
        q.commitDeadline = commitDeadline;
        q.revealDeadline = revealDeadline;
        q.claimDeadline = claimDeadline;
        q.solutionCommit = solutionCommit;

        emit QuizCreated(quizId, _msgSender(), token, entryFee, start, commitDeadline, revealDeadline, claimDeadline, solutionCommit);
    }

    // --------
    // Commit
    // --------

    function commitAnswer(uint256 quizId, bytes32 commitment) public nonReentrant whenNotPaused {
        Quiz storage q = quizzes[quizId];
        require(q.creator != address(0), "quiz");
        uint256 ts = block.timestamp;
        require(ts >= q.start && ts <= q.commitDeadline, "commit closed");
        require(!hasCommitted[quizId][_msgSender()], "committed");
        require(commitment != bytes32(0), "commitment");

        IERC20 token = IERC20(q.token);
        uint256 balBefore = token.balanceOf(address(this));
        token.safeTransferFrom(_msgSender(), address(this), q.entryFee);
        uint256 balAfter = token.balanceOf(address(this));
        require(balAfter - balBefore == q.entryFee, "fee-on-transfer");

        hasCommitted[quizId][_msgSender()] = true;
        commitments[quizId][_msgSender()] = commitment;
        paidAmount[quizId][_msgSender()] = q.entryFee;
        q.totalCommitted += uint128(q.entryFee);
        emit AnswerCommitted(quizId, _msgSender(), commitment);
    }

    function commitAnswerWithPermit(
        uint256 quizId,
        bytes32 commitment,
        uint256 permitDeadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external {
        Quiz storage q = quizzes[quizId];
        IERC20Permit(q.token).permit(_msgSender(), address(this), q.entryFee, permitDeadline, v, r, s);
        commitAnswer(quizId, commitment);
    }

    // --------
    // Reveal
    // --------

    function revealSolution(uint256 quizId, string calldata solution, bytes32 salt) external whenNotPaused {
        Quiz storage q = quizzes[quizId];
        require(_msgSender() == q.creator || _msgSender() == owner(), "not creator");
        require(block.timestamp > q.commitDeadline && block.timestamp <= q.revealDeadline, "time");
        require(!q.solutionRevealed, "revealed");
        bytes32 computed = keccak256(abi.encodePacked(solution, salt));
        require(computed == q.solutionCommit, "bad reveal");
        q.solutionPlainHash = keccak256(abi.encodePacked(solution));
        q.solutionRevealed = true;
        emit SolutionRevealed(quizId, q.solutionPlainHash);
    }

    function revealAnswer(uint256 quizId, string calldata answer, bytes32 salt) external whenNotPaused {
        Quiz storage q = quizzes[quizId];
        require(q.solutionRevealed, "no solution");
        require(block.timestamp > q.commitDeadline && block.timestamp <= q.revealDeadline, "time");
        require(hasCommitted[quizId][_msgSender()], "no commit");
        require(!hasRevealed[quizId][_msgSender()], "revealed");
        bytes32 commitCheck = keccak256(abi.encodePacked(answer, salt));
        require(commitCheck == commitments[quizId][_msgSender()], "bad reveal");

        hasRevealed[quizId][_msgSender()] = true;
        bytes32 plain = keccak256(abi.encodePacked(answer));
        answerPlainHash[quizId][_msgSender()] = plain;
        bool win = (plain == q.solutionPlainHash);
        if (win) {
            isWinner[quizId][_msgSender()] = true;
            q.winnersCount += 1;
        }
        emit AnswerRevealed(quizId, _msgSender(), win);
    }

    // -------
    // Claim
    // -------

    function claim(uint256 quizId, address to) external nonReentrant whenNotPaused {
        Quiz storage q = quizzes[quizId];
        require(q.solutionRevealed, "no solution");
        require(block.timestamp > q.revealDeadline && block.timestamp <= q.claimDeadline, "time");
        require(isWinner[quizId][_msgSender()], "not winner");
        require(!hasClaimed[quizId][_msgSender()], "claimed");

        _chargeFeeIfNeeded(q);

        uint256 netPool = uint256(q.totalCommitted) - uint256(q.feeAmount);
        uint256 winners = uint256(q.winnersCount);
        require(winners > 0, "no winners");

        uint256 baseShare = netPool / winners;
        uint256 remainder = netPool % winners;
        uint256 claimedCount = uint256(q.claimedCount);
        uint256 claimedOut = uint256(q.claimedOut);

        uint256 baseDistributed = baseShare * claimedCount;
        uint256 remainderClaimed = claimedOut > baseDistributed ? claimedOut - baseDistributed : 0;
        uint256 amount = baseShare;
        bool poolRemaining = netPool > claimedOut;
        if (remainderClaimed < remainder && poolRemaining) {
            amount += 1;
        }

        uint256 remainingPool = poolRemaining ? netPool - claimedOut : 0;
        if (amount > remainingPool) {
            amount = remainingPool;
        }

        q.claimedCount += 1;
        q.claimedOut += uint128(amount);
        hasClaimed[quizId][_msgSender()] = true;
        address receiver = to == address(0) ? _msgSender() : to;
        if (amount > 0) {
            IERC20(q.token).safeTransfer(receiver, amount);
        }
        emit Claimed(quizId, _msgSender(), amount);
    }

    function _chargeFeeIfNeeded(Quiz storage q) internal {
        if (!q.feeCharged) {
            uint128 fee = uint128((uint256(q.totalCommitted) * uint256(platformFeeBps)) / 10000);
            q.feeAmount = fee;
            q.feeCharged = true;
            if (fee > 0) {
                IERC20(q.token).safeTransfer(feeRecipient, fee);
            }
        }
    }

    // -------
    // Refund
    // -------

    function refund(uint256 quizId, address to) external nonReentrant {
        Quiz storage q = quizzes[quizId];
        require(!q.solutionRevealed && block.timestamp > q.revealDeadline, "not refundable");
        require(hasCommitted[quizId][_msgSender()], "no commit");
        require(!refunded[quizId][_msgSender()], "refunded");
        uint256 amount = paidAmount[quizId][_msgSender()];
        require(amount > 0, "amount");
        refunded[quizId][_msgSender()] = true;
        // reduce the pool accounting
        q.totalCommitted -= uint128(amount);
        address receiver = to == address(0) ? _msgSender() : to;
        IERC20(q.token).safeTransfer(receiver, amount);
        emit Refunded(quizId, _msgSender(), amount);
    }

    // -------
    // Sweep
    // -------

    function sweepUnclaimed(uint256 quizId, address to) external nonReentrant {
        Quiz storage q = quizzes[quizId];
        require(_msgSender() == q.creator || _msgSender() == owner(), "not creator");
        require(block.timestamp > q.claimDeadline, "not ended");
        require(q.solutionRevealed, "no solution");

        _chargeFeeIfNeeded(q);

        uint256 leftover = uint256(q.totalCommitted) - uint256(q.feeAmount) - uint256(q.claimedOut);
        require(leftover > 0, "nothing");
        address receiver = to == address(0) ? q.creator : to;
        IERC20(q.token).safeTransfer(receiver, leftover);
        q.claimedOut += uint128(leftover); // mark as distributed
        emit FundsSwept(quizId, receiver, leftover);
    }

    // -------
    // Views
    // -------

    function commitmentOf(string memory answer, bytes32 salt) external pure returns (bytes32) {
        return keccak256(abi.encodePacked(answer, salt));
    }

    function answerHashOf(string memory answer) external pure returns (bytes32) {
        return keccak256(abi.encodePacked(answer));
    }

    function claimable(uint256 quizId, address account) external view returns (uint256) {
        Quiz storage q = quizzes[quizId];
        if (!q.solutionRevealed) return 0;
        if (block.timestamp <= q.revealDeadline || block.timestamp > q.claimDeadline) return 0;
        if (!isWinner[quizId][account] || hasClaimed[quizId][account]) return 0;
        uint256 fee = q.feeCharged ? q.feeAmount : (uint256(q.totalCommitted) * uint256(platformFeeBps)) / 10000;
        uint256 netPool = uint256(q.totalCommitted) - fee;
        uint256 winners = uint256(q.winnersCount);
        if (winners == 0) return 0;

        uint256 baseShare = netPool / winners;
        uint256 remainder = netPool % winners;
        uint256 claimedCount = uint256(q.claimedCount);
        uint256 claimedOut = uint256(q.claimedOut);

        uint256 baseDistributed = baseShare * claimedCount;
        uint256 remainderClaimed = claimedOut > baseDistributed ? claimedOut - baseDistributed : 0;

        uint256 amount = baseShare;
        bool poolRemaining = netPool > claimedOut;
        if (remainderClaimed < remainder && poolRemaining) {
            amount += 1;
        }

        uint256 remainingPool = poolRemaining ? netPool - claimedOut : 0;
        if (amount > remainingPool) {
            amount = remainingPool;
        }

        return amount;
    }

    function windows(uint256 quizId) external view returns (uint32 start, uint32 commitDeadline, uint32 revealDeadline, uint32 claimDeadline) {
        Quiz storage q = quizzes[quizId];
        return (q.start, q.commitDeadline, q.revealDeadline, q.claimDeadline);
    }

    uint256[43] private __gap;
}
