// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {CryptoQuizzes} from "../contracts/CryptoQuizzes.sol";
import {TestERC20} from "../contracts/mocks/TestERC20.sol";
import {TestERC20Permit} from "../contracts/mocks/TestERC20Permit.sol";
import {TestERC20FeeOnTransfer} from "../contracts/mocks/TestERC20FeeOnTransfer.sol";
import {TestBase} from "./utils/TestBase.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {IERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Permit.sol";

contract CryptoQuizzesSolidityTest is TestBase {
    struct QuizInfo {
        uint256 quizId;
        uint48 startTs;
        uint48 commitDeadline;
        uint48 revealDeadline;
        uint48 claimDeadline;
        string[] answers;
        bytes32[] questionSalts;
    }

    CryptoQuizzes internal quizzes;
    TestERC20 internal usdc;
    TestERC20Permit internal dai;
    TestERC20FeeOnTransfer internal feeToken;

    uint96 internal constant ENTRY_FEE = 1_000_000; // 1 USDC with 6 decimals
    uint256 internal constant OWNER_PK = 0xA11CE;
    uint256 internal constant CREATOR_PK = 0xC0FFEE;
    uint256 internal constant ALICE_PK = 0xAAA1;
    uint256 internal constant BOB_PK = 0xBBB2;
    uint256 internal constant CAROL_PK = 0xCCC3;
    uint256 internal constant OUTSIDER_PK = 0xDDD4;
    uint256 internal constant FEE_RECIPIENT_PK = 0xFEE;
    bytes32 private constant PERMIT_TYPEHASH =
        keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)");

    // uppercase actor labels improve readability in test flows
    // forge-lint: disable-next-line(mixed-case-variable)
    address internal OWNER;
    // forge-lint: disable-next-line(mixed-case-variable)
    address internal CREATOR;
    // forge-lint: disable-next-line(mixed-case-variable)
    address internal ALICE;
    // forge-lint: disable-next-line(mixed-case-variable)
    address internal BOB;
    // forge-lint: disable-next-line(mixed-case-variable)
    address internal CAROL;
    // forge-lint: disable-next-line(mixed-case-variable)
    address internal OUTSIDER;
    // forge-lint: disable-next-line(mixed-case-variable)
    address internal FEE_RECIPIENT;

    function setUp() public {
        OWNER = vm.addr(OWNER_PK);
        CREATOR = vm.addr(CREATOR_PK);
        ALICE = vm.addr(ALICE_PK);
        BOB = vm.addr(BOB_PK);
        CAROL = vm.addr(CAROL_PK);
        OUTSIDER = vm.addr(OUTSIDER_PK);
        FEE_RECIPIENT = vm.addr(FEE_RECIPIENT_PK);

        CryptoQuizzes implementation = new CryptoQuizzes();
        ERC1967Proxy proxy = new ERC1967Proxy(address(implementation), "");
        quizzes = CryptoQuizzes(address(proxy));

        usdc = new TestERC20("USD Coin", "USDC", 6);
        dai = new TestERC20Permit("DAI Stablecoin", "DAI", 18);
        feeToken = new TestERC20FeeOnTransfer("FEE", "FEE", 18, 100, FEE_RECIPIENT);

        vm.startPrank(OWNER);
        quizzes.initialize(FEE_RECIPIENT, 3000);
        quizzes.setAcceptedToken(address(usdc), true, ENTRY_FEE);
        quizzes.setAcceptedToken(address(dai), true, 1e18);
        quizzes.setMaxWinnersBps(5_000);
        
        // Grant QUIZ_ADMIN_ROLE to test accounts
        quizzes.grantQuizAdmin(CREATOR);
        quizzes.grantQuizAdmin(ALICE);
        quizzes.grantQuizAdmin(OWNER);
        vm.stopPrank();

        _mintAndApproveUsdc(OWNER);
        _mintAndApproveUsdc(CREATOR);
        _mintAndApproveUsdc(ALICE);
        _mintAndApproveUsdc(BOB);
        _mintAndApproveUsdc(CAROL);
        _mintAndApproveUsdc(OUTSIDER);
        _mintAndApproveUsdc(FEE_RECIPIENT);

        _mintAndApproveDai(ALICE);
        _mintAndApproveDai(BOB);
        _mintAndApproveDai(OWNER);

        feeToken.mint(ALICE, 1_000_000_000 * 1e18);
        vm.prank(ALICE);
        feeToken.approve(address(quizzes), type(uint256).max);
    }

    function testRewardsFavorAccuracyThenRevealOrder() public {
        QuizInfo memory quiz = _createQuiz(
            _twoAnswers("a", "b"),
            address(usdc),
            ENTRY_FEE,
            10,
            60,
            60,
            80
        );

        bytes32[] memory playerSalts = _buildPlayerSalts(4);
        _registerPlayers(quiz.quizId, ALICE, BOB, CAROL, OUTSIDER);

        vm.warp(quiz.commitDeadline - 10);
        _commitAnswers(quiz.quizId, ALICE, quiz.answers, playerSalts[0]);
        _commitAnswers(quiz.quizId, BOB, quiz.answers, playerSalts[1]);

        string[] memory carolAnswers = _twoAnswers("a", "x");
        _commitAnswers(quiz.quizId, CAROL, carolAnswers, playerSalts[2]);
        string[] memory outsiderAnswers = _twoAnswers("x", "x");
        _commitAnswers(quiz.quizId, OUTSIDER, outsiderAnswers, playerSalts[3]);

        vm.warp(quiz.commitDeadline + 1);
        vm.prank(CREATOR);
        quizzes.revealSolution(quiz.quizId, quiz.answers, quiz.questionSalts);

        vm.prank(ALICE);
        quizzes.revealAnswer(quiz.quizId, quiz.answers, playerSalts[0]);
        vm.warp(block.timestamp + 5);
        vm.prank(BOB);
        quizzes.revealAnswer(quiz.quizId, quiz.answers, playerSalts[1]);
        vm.prank(CAROL);
        quizzes.revealAnswer(quiz.quizId, carolAnswers, playerSalts[2]);
        vm.prank(OUTSIDER);
        quizzes.revealAnswer(quiz.quizId, outsiderAnswers, playerSalts[3]);

        vm.warp(quiz.revealDeadline + 1);
        quizzes.finalizeWinners(quiz.quizId);
        assertEq(quizzes.isWinner(quiz.quizId, ALICE), true, "alice should win");
        assertEq(quizzes.isWinner(quiz.quizId, BOB), true, "bob should win");
        assertEq(quizzes.isWinner(quiz.quizId, CAROL), false, "carol out");

        vm.warp(quiz.revealDeadline + 20);
        vm.expectRevert(abi.encodeWithSignature("CQErr(uint8)", 27));
        vm.prank(CAROL);
        quizzes.claim(quiz.quizId, address(usdc), CAROL);

        uint256 feeBefore = usdc.balanceOf(FEE_RECIPIENT);
        vm.prank(ALICE);
        quizzes.claim(quiz.quizId, address(usdc), ALICE);
        vm.prank(BOB);
        quizzes.claim(quiz.quizId, address(usdc), BOB);
        uint256 feeAfter = usdc.balanceOf(FEE_RECIPIENT);
        require(feeAfter > feeBefore, "admin fee should increase");
    }

    function testClaimAutoFinalizesWinners() public {
        QuizInfo memory quiz = _createQuiz(
            _singleAnswerArray("fast"),
            address(usdc),
            ENTRY_FEE,
            10,
            50,
            60,
            80
        );

        bytes32[] memory playerSalts = _buildPlayerSalts(2);
        _registerPlayers(quiz.quizId, ALICE, BOB);

        vm.warp(quiz.commitDeadline - 5);
        _commitAnswers(quiz.quizId, ALICE, quiz.answers, playerSalts[0]);
        string[] memory wrong = _singleAnswerArray("slow");
        _commitAnswers(quiz.quizId, BOB, wrong, playerSalts[1]);

        vm.warp(quiz.commitDeadline + 1);
        vm.prank(CREATOR);
        quizzes.revealSolution(quiz.quizId, quiz.answers, quiz.questionSalts);
        vm.prank(ALICE);
        quizzes.revealAnswer(quiz.quizId, quiz.answers, playerSalts[0]);
        vm.prank(BOB);
        quizzes.revealAnswer(quiz.quizId, wrong, playerSalts[1]);

        vm.warp(quiz.revealDeadline + 1);
        vm.prank(ALICE);
        quizzes.claim(quiz.quizId, address(usdc), ALICE);
        assertEq(quizzes.isWinner(quiz.quizId, ALICE), true, "alice remains winner");

        vm.expectRevert(abi.encodeWithSignature("CQErr(uint8)", 41));
        quizzes.finalizeWinners(quiz.quizId);
    }

    function testBreaksTiesByRevealOrder() public {
        QuizInfo memory quiz = _createQuiz(
            _singleAnswerArray("alpha"),
            address(usdc),
            ENTRY_FEE,
            10,
            40,
            40,
            80
        );

        bytes32[] memory playerSalts = _buildPlayerSalts(4);
        _registerPlayers(quiz.quizId, ALICE, BOB, CAROL, OUTSIDER);

        vm.warp(quiz.startTs + 1);
        _commitAnswers(quiz.quizId, ALICE, quiz.answers, playerSalts[0]);
        _commitAnswers(quiz.quizId, BOB, quiz.answers, playerSalts[1]);
        _commitAnswers(quiz.quizId, CAROL, quiz.answers, playerSalts[2]);
        _commitAnswers(quiz.quizId, OUTSIDER, quiz.answers, playerSalts[3]);

        vm.warp(quiz.commitDeadline + 1);
        vm.prank(CREATOR);
        quizzes.revealSolution(quiz.quizId, quiz.answers, quiz.questionSalts);

        vm.prank(ALICE);
        quizzes.revealAnswer(quiz.quizId, quiz.answers, playerSalts[0]);
        vm.warp(block.timestamp + 1);
        vm.prank(BOB);
        quizzes.revealAnswer(quiz.quizId, quiz.answers, playerSalts[1]);
        vm.warp(block.timestamp + 1);
        vm.prank(CAROL);
        quizzes.revealAnswer(quiz.quizId, quiz.answers, playerSalts[2]);
        vm.prank(OUTSIDER);
        quizzes.revealAnswer(quiz.quizId, quiz.answers, playerSalts[3]);

        vm.warp(quiz.revealDeadline + 1);
        quizzes.finalizeWinners(quiz.quizId);
        assertEq(quizzes.isWinner(quiz.quizId, ALICE), true, "alice winner");
        assertEq(quizzes.isWinner(quiz.quizId, BOB), true, "bob winner");
        assertEq(quizzes.isWinner(quiz.quizId, CAROL), false, "carol tie-broken out");
    }

    function testReferralRewardsReservedUntilClaim() public {
        vm.prank(OWNER);
        quizzes.setReferralConfig(300, 300);

        QuizInfo memory quiz = _createQuiz(
            _singleAnswerArray("truth"),
            address(usdc),
            ENTRY_FEE,
            10,
            50,
            50,
            80
        );

        vm.prank(ALICE);
        quizzes.register(quiz.quizId);
        vm.prank(BOB);
        quizzes.registerWithReferrer(quiz.quizId, ALICE);

        vm.warp(quiz.commitDeadline - 2);
        _commitAnswers(quiz.quizId, ALICE, quiz.answers, keccak256("alice"));
        _commitAnswers(quiz.quizId, BOB, _singleAnswerArray("wrong"), keccak256("bob"));

        vm.expectRevert(abi.encodeWithSignature("CQErr(uint8)", 6));
        vm.prank(OWNER);
        quizzes.withdrawAvailable(quiz.quizId, OWNER);

        vm.warp(quiz.commitDeadline + 1);
        vm.prank(CREATOR);
        quizzes.revealSolution(quiz.quizId, quiz.answers, quiz.questionSalts);

        vm.warp(quiz.revealDeadline + 1);
        quizzes.finalizeWinners(quiz.quizId);

        vm.warp(quiz.claimDeadline + 1);
        vm.prank(OWNER);
        quizzes.withdrawAvailable(quiz.quizId, OWNER);

        (, uint256 baseUnits) = quizzes.poolBalanceOf(quiz.quizId, address(usdc));
        uint256 referralHoldback = (uint256(ENTRY_FEE) * 300) / 10000;
        assertEq(baseUnits, referralHoldback, "referral holdback reserved");

        vm.expectRevert(abi.encodeWithSignature("CQErr(uint8)", 35));
        vm.prank(OWNER);
        quizzes.withdrawAvailable(quiz.quizId, OWNER);

        uint256[] memory quizIds = new uint256[](1);
        quizIds[0] = quiz.quizId;
        vm.prank(ALICE);
        quizzes.claimReferralRewards(quizIds, address(usdc), ALICE);

        vm.expectRevert(abi.encodeWithSignature("CQErr(uint8)", 35));
        vm.prank(OWNER);
        quizzes.withdrawAvailable(quiz.quizId, OWNER);
    }

    function testMultiTokenEntryAndClaimAuto() public {
        QuizInfo memory quiz = _createQuiz(
            _singleAnswerArray("multi"),
            address(usdc),
            ENTRY_FEE,
            10,
            50,
            60,
            80
        );

        vm.prank(ALICE);
        quizzes.register(quiz.quizId);

        vm.prank(BOB);
        quizzes.registerWithToken(quiz.quizId, address(dai));

        vm.warp(quiz.commitDeadline - 1);
        bytes32[] memory playerSalts = _buildPlayerSalts(2);
        _commitAnswers(quiz.quizId, ALICE, quiz.answers, playerSalts[0]);
        _commitAnswers(quiz.quizId, BOB, _singleAnswerArray("fail"), playerSalts[1]);

        vm.warp(quiz.commitDeadline + 1);
        vm.prank(CREATOR);
        quizzes.revealSolution(quiz.quizId, quiz.answers, quiz.questionSalts);
        vm.prank(ALICE);
        quizzes.revealAnswer(quiz.quizId, quiz.answers, playerSalts[0]);
        vm.prank(BOB);
        quizzes.revealAnswer(quiz.quizId, _singleAnswerArray("fail"), playerSalts[1]);

        vm.warp(quiz.revealDeadline + 1);
        quizzes.finalizeWinners(quiz.quizId);

        vm.expectRevert(abi.encodeWithSignature("CQErr(uint8)", 27));
        vm.prank(BOB);
        quizzes.claim(quiz.quizId, address(usdc), BOB);

        vm.prank(ALICE);
        quizzes.claimAuto(quiz.quizId, ALICE);
    }

    function testSupportsPermitRegistrationAndWinnerClaims() public {
        uint96 daiEntryFee = 1e18;
        QuizInfo memory quiz = _createQuiz(
            _singleAnswerArray("permit"),
            address(dai),
            daiEntryFee,
            10,
            40,
            60,
            80
        );

        uint256 deadline = block.timestamp + 3600;
        (uint8 v, bytes32 r, bytes32 s) = _signPermit(
            IERC20Permit(address(dai)),
            ALICE_PK,
            ALICE,
            address(quizzes),
            daiEntryFee,
            deadline
        );

        vm.prank(ALICE);
        quizzes.registerWithPermit(quiz.quizId, deadline, v, r, s);

        vm.warp(quiz.commitDeadline - 1);
        bytes32 salt = keccak256("permit");
        _commitAnswers(quiz.quizId, ALICE, quiz.answers, salt);

        vm.warp(quiz.commitDeadline + 1);
        vm.prank(CREATOR);
        quizzes.revealSolution(quiz.quizId, quiz.answers, quiz.questionSalts);
        vm.prank(ALICE);
        quizzes.revealAnswer(quiz.quizId, quiz.answers, salt);

        vm.warp(quiz.revealDeadline + 1);
        quizzes.finalizeWinners(quiz.quizId);

        vm.prank(ALICE);
        quizzes.claim(quiz.quizId, address(dai), ALICE);
    }

    function testPauseBlocksCommitsAndResumes() public {
        QuizInfo memory quiz = _createQuiz(
            _singleAnswerArray("pause"),
            address(usdc),
            ENTRY_FEE,
            10,
            40,
            60,
            80
        );

        vm.prank(ALICE);
        quizzes.register(quiz.quizId);

        vm.warp(quiz.commitDeadline - 5);
        vm.prank(OWNER);
        quizzes.pause();

        vm.expectRevert(abi.encodeWithSignature("EnforcedPause()"));
        vm.prank(ALICE);
        quizzes.commitAnswer(quiz.quizId, keccak256("pause"));

        vm.prank(OWNER);
        quizzes.unpause();

        bytes32 salt = keccak256("pauseSalt");
        _commitAnswers(quiz.quizId, ALICE, quiz.answers, salt);

        vm.warp(quiz.commitDeadline + 1);
        vm.prank(CREATOR);
        quizzes.revealSolution(quiz.quizId, quiz.answers, quiz.questionSalts);
        vm.prank(ALICE);
        quizzes.revealAnswer(quiz.quizId, quiz.answers, salt);

        vm.warp(quiz.revealDeadline + 1);
        quizzes.finalizeWinners(quiz.quizId);
    }

    function testAccessControlGuardsAdminSetters() public {
        vm.expectRevert(abi.encodeWithSignature("OwnableUnauthorizedAccount(address)", OUTSIDER));
        vm.prank(OUTSIDER);
        quizzes.setAcceptedToken(address(usdc), true, 1);

        vm.expectRevert(abi.encodeWithSignature("CQErr(uint8)", 8));
        vm.prank(OWNER);
        quizzes.setAcceptedToken(address(0), true, 1);

        TestERC20 zero = new TestERC20("Zero", "ZERO", 0);
        vm.expectRevert(abi.encodeWithSignature("CQErr(uint8)", 38));
        vm.prank(OWNER);
        quizzes.setAcceptedToken(address(zero), true, 1);
    }

    function testRejectsFeeOnTransferTokensOnRegister() public {
        vm.prank(OWNER);
        quizzes.setAcceptedToken(address(feeToken), true, 1);

        QuizInfo memory quiz = _createQuiz(
            _singleAnswerArray("fee"),
            address(feeToken),
            100 * 1e18,
            10,
            40,
            60,
            80
        );

        vm.expectRevert(abi.encodeWithSignature("CQErr(uint8)", 11));
        vm.prank(ALICE);
        quizzes.register(quiz.quizId);
    }

    function testUpgradePreservesStateAndAddsFunction() public {
        QuizInfo memory quiz = _createQuiz(
            _singleAnswerArray("upgrade"),
            address(usdc),
            ENTRY_FEE,
            10,
            40,
            60,
            80
        );

        bytes32[] memory salts = _buildPlayerSalts(2);
        _registerPlayers(quiz.quizId, ALICE, BOB);

        vm.warp(quiz.commitDeadline - 1);
        _commitAnswers(quiz.quizId, ALICE, quiz.answers, salts[0]);
        _commitAnswers(quiz.quizId, BOB, _singleAnswerArray("wrong"), salts[1]);

        vm.warp(quiz.commitDeadline + 1);
        vm.prank(CREATOR);
        quizzes.revealSolution(quiz.quizId, quiz.answers, quiz.questionSalts);
        vm.prank(ALICE);
        quizzes.revealAnswer(quiz.quizId, quiz.answers, salts[0]);
        vm.prank(BOB);
        quizzes.revealAnswer(quiz.quizId, _singleAnswerArray("wrong"), salts[1]);

        vm.warp(quiz.revealDeadline + 1);
        quizzes.finalizeWinners(quiz.quizId);

        CryptoQuizzesV2 newImpl = new CryptoQuizzesV2();
        vm.prank(OWNER);
        quizzes.upgradeToAndCall(address(newImpl), "");

        assertEq(CryptoQuizzesV2(address(quizzes)).version(), 2, "version should upgrade");
        assertEq(quizzes.isWinner(quiz.quizId, ALICE), true, "winner persists");

        vm.warp(quiz.claimDeadline);
        vm.prank(ALICE);
        quizzes.claim(quiz.quizId, address(usdc), ALICE);
    }

    function testUpgradeRequiresOwner() public {
        CryptoQuizzesV2 newImpl = new CryptoQuizzesV2();
        vm.expectRevert(abi.encodeWithSignature("OwnableUnauthorizedAccount(address)", ALICE));
        vm.prank(ALICE);
        quizzes.upgradeToAndCall(address(newImpl), "");
    }

    // -------------------------------------------------
    // helper routines
    // -------------------------------------------------

    function _createQuiz(
        string[] memory answers,
        address token,
        uint96 entryFee,
        uint48 registerBuffer,
        uint48 commitDuration,
        uint48 revealDuration,
        uint48 claimDuration
    ) internal returns (QuizInfo memory info) {
        (bytes32[] memory questionSalts, bytes32[] memory commits) = _buildQuestionData(answers);
        uint48 startTs = uint48(block.timestamp + quizzes.REGISTER_CUTOFF() + registerBuffer);
        info.answers = answers;
        info.questionSalts = questionSalts;
        info.startTs = startTs;
        info.commitDeadline = startTs + commitDuration;
        info.revealDeadline = info.commitDeadline + revealDuration;
        info.claimDeadline = info.revealDeadline + claimDuration;

        vm.prank(CREATOR);
        info.quizId = quizzes.createQuiz(
            token,
            entryFee,
            info.startTs,
            info.commitDeadline,
            info.revealDeadline,
            info.claimDeadline,
            commits
        );
    }

    function _registerPlayers(uint256 quizId, address p1, address p2) internal {
        _register(quizId, p1);
        _register(quizId, p2);
    }

    function _registerPlayers(uint256 quizId, address p1, address p2, address p3, address p4) internal {
        _register(quizId, p1);
        _register(quizId, p2);
        _register(quizId, p3);
        _register(quizId, p4);
    }

    function _register(uint256 quizId, address player) internal {
        vm.prank(player);
        quizzes.register(quizId);
    }

    function _commitAnswers(
        uint256 quizId,
        address player,
        string[] memory provided,
        bytes32 salt
    ) internal {
        bytes32 commitment = keccak256(abi.encode(provided, salt));
        vm.prank(player);
        quizzes.commitAnswer(quizId, commitment);
    }

    function _mintAndApproveUsdc(address player) internal {
        uint256 mintAmount = 1_000_000_000 * 1e6;
        usdc.mint(player, mintAmount);
        vm.prank(player);
        usdc.approve(address(quizzes), type(uint256).max);
    }

    function _mintAndApproveDai(address player) internal {
        uint256 mintAmount = 1_000_000_000 * 1e18;
        dai.mint(player, mintAmount);
        vm.prank(player);
        dai.approve(address(quizzes), type(uint256).max);
    }

    function _buildQuestionData(string[] memory answers)
        internal
        pure
        returns (bytes32[] memory salts, bytes32[] memory commits)
    {
        uint256 len = answers.length;
        salts = new bytes32[](len);
        commits = new bytes32[](len);
        for (uint256 i = 0; i < len; ++i) {
            salts[i] = keccak256(abi.encodePacked("salt", i));
            commits[i] = keccak256(abi.encodePacked(answers[i], salts[i]));
        }
    }

    function _twoAnswers(string memory first, string memory second) internal pure returns (string[] memory arr) {
        arr = new string[](2);
        arr[0] = first;
        arr[1] = second;
    }

    function _singleAnswerArray(string memory only) internal pure returns (string[] memory arr) {
        arr = new string[](1);
        arr[0] = only;
    }

    function _buildPlayerSalts(uint256 count) internal pure returns (bytes32[] memory salts) {
        salts = new bytes32[](count);
        for (uint256 i = 0; i < count; ++i) {
            salts[i] = keccak256(abi.encodePacked("player", i));
        }
    }

    function _signPermit(
        IERC20Permit token,
        uint256 ownerPk,
        address owner,
        address spender,
        uint256 value,
        uint256 deadline
    ) internal returns (uint8 v, bytes32 r, bytes32 s) {
        uint256 nonce = token.nonces(owner);
        bytes32 structHash = keccak256(abi.encode(PERMIT_TYPEHASH, owner, spender, value, nonce, deadline));
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", token.DOMAIN_SEPARATOR(), structHash));
        (v, r, s) = vm.sign(ownerPk, digest);
    }
}

contract CryptoQuizzesV2 is CryptoQuizzes {
    function version() external pure returns (uint256) {
        return 2;
    }
}
