/* eslint-disable no-console */
/**
 * LIVE END-TO-END TEST on Arbitrum Sepolia
 * 
 * This script performs a REAL game simulation on the deployed testnet contract:
 * 1. Create a quiz
 * 2. Register players
 * 3. Commit answers
 * 4. Reveal solution
 * 5. Reveal answers
 * 6. Claim prizes
 * 
 * Requirements:
 * - Deployed contract on Arbitrum Sepolia
 * - Testnet ETH for gas
 * - Mock USDT token (or deploy one)
 */

const { ethers } = require("hardhat");
require("dotenv").config();

// Configuration
const DEPLOYED_PROXY = "0x133B5ba43Acc380dCD6F9981a2cd985871c8b9Dd";
const NETWORK = "arbitrumSepolia";

// Colors for console output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  green: '\x1b[32m',
  blue: '\x1b[34m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
};

function log(color, ...args) {
  console.log(color + args.join(' ') + colors.reset);
}

function section(title) {
  console.log('\n' + '='.repeat(60));
  log(colors.bright + colors.cyan, title);
  console.log('='.repeat(60) + '\n');
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  section('🎮 LIVE E2E TEST - CryptoQuizzes on Arbitrum Sepolia');

  // Get signers
  const [deployer, player1, player2, player3] = await ethers.getSigners();
  
  log(colors.blue, '📍 Network:', NETWORK);
  log(colors.blue, '📍 Contract:', DEPLOYED_PROXY);
  log(colors.blue, '👤 Deployer:', deployer.address);
  log(colors.blue, '👤 Player 1:', player1.address);
  log(colors.blue, '👤 Player 2:', player2.address);
  log(colors.blue, '👤 Player 3:', player3.address);
  
  // Connect to deployed contract
  const quiz = await ethers.getContractAt("CryptoQuizzes", DEPLOYED_PROXY);
  
  // Step 0: Check contract state
  section('📊 STEP 0: Check Contract State');
  
  const owner = await quiz.owner();
  const adminRecipient = await quiz.adminRecipient();
  const adminFeeBps = await quiz.adminFeeBps();
  const quizCount = await quiz.quizCount();
  
  log(colors.green, '✓ Owner:', owner);
  log(colors.green, '✓ Admin Recipient:', adminRecipient);
  log(colors.green, '✓ Platform Fee:', adminFeeBps.toString(), 'bps (', Number(adminFeeBps) / 100, '%)');
  log(colors.green, '✓ Total Quizzes:', quizCount.toString());
  
  // Step 1: Deploy or use mock token
  section('💰 STEP 1: Setup Mock USDT Token');
  
  // Deploy a simple ERC20 mock for testing
  log(colors.yellow, 'Deploying mock USDT token...');
  const MockToken = await ethers.getContractFactory("MockERC20");
  const mockUSDT = await MockToken.deploy("Mock USDT", "mUSDT", 6); // 6 decimals like USDT
  await mockUSDT.waitForDeployment();
  const tokenAddress = await mockUSDT.getAddress();
  
  log(colors.green, '✓ Mock USDT deployed at:', tokenAddress);
  
  // Mint tokens to players
  const mintAmount = ethers.parseUnits("100", 6); // 100 USDT per player
  log(colors.yellow, 'Minting tokens to players...');
  
  await mockUSDT.mint(player1.address, mintAmount);
  await mockUSDT.mint(player2.address, mintAmount);
  await mockUSDT.mint(player3.address, mintAmount);
  
  log(colors.green, '✓ Minted 100 USDT to each player');
  
  // Step 2: Configure accepted token
  section('⚙️  STEP 2: Configure Token on Contract');
  
  const minEntry = ethers.parseUnits("1", 6); // 1 USDT minimum
  log(colors.yellow, 'Setting token as accepted...');
  
  const tx = await quiz.setAcceptedToken(tokenAddress, true, minEntry);
  await tx.wait();
  
  log(colors.green, '✓ Token configured (min entry: 1 USDT)');
  
  // Step 3: Create a quiz
  section('📝 STEP 3: Create Quiz');
  
  const now = Math.floor(Date.now() / 1000);
  const startTime = now + 60; // Start in 1 minute
  const commitDeadline = startTime + 120; // 2 minutes to commit
  const revealDeadline = commitDeadline + 60; // 1 minute to reveal
  const claimDeadline = revealDeadline + 300; // 5 minutes to claim
  
  // Questions with commitment
  const questions = [
    { answer: "Paris", salt: "salt123" },
    { answer: "42", salt: "salt456" },
    { answer: "Ethereum", salt: "salt789" },
  ];
  
  const questionCommits = questions.map(q => 
    ethers.keccak256(ethers.toUtf8Bytes(q.answer + q.salt))
  );
  
  log(colors.yellow, 'Creating quiz...');
  log(colors.blue, '  Start:', new Date(startTime * 1000).toLocaleString());
  log(colors.blue, '  Commit deadline:', new Date(commitDeadline * 1000).toLocaleString());
  log(colors.blue, '  Reveal deadline:', new Date(revealDeadline * 1000).toLocaleString());
  log(colors.blue, '  Claim deadline:', new Date(claimDeadline * 1000).toLocaleString());
  
  const createTx = await quiz.createQuiz(
    tokenAddress,
    minEntry,
    startTime,
    commitDeadline,
    revealDeadline,
    claimDeadline,
    questionCommits
  );
  const receipt = await createTx.wait();
  
  // Get quiz ID from event
  const quizId = await quiz.quizCount();
  
  log(colors.green, '✓ Quiz created! ID:', quizId.toString());
  log(colors.green, '✓ Entry fee: 1 USDT');
  log(colors.green, '✓ Questions:', questions.length);
  
  // Step 4: Register players
  section('🎫 STEP 4: Register Players');
  
  log(colors.yellow, 'Waiting for registration period (1 minute before start)...');
  const timeUntilReg = (startTime - 120) - Math.floor(Date.now() / 1000);
  if (timeUntilReg > 0) {
    log(colors.blue, `  Waiting ${timeUntilReg} seconds...`);
    await sleep(timeUntilReg * 1000);
  }
  
  log(colors.yellow, 'Registering players...');
  
  // Approve tokens
  const entryFee = minEntry;
  await mockUSDT.connect(player1).approve(DEPLOYED_PROXY, entryFee);
  await mockUSDT.connect(player2).approve(DEPLOYED_PROXY, entryFee);
  await mockUSDT.connect(player3).approve(DEPLOYED_PROXY, entryFee);
  
  // Register
  await (await quiz.connect(player1).register(quizId)).wait();
  log(colors.green, '✓ Player 1 registered');
  
  await (await quiz.connect(player2).register(quizId)).wait();
  log(colors.green, '✓ Player 2 registered');
  
  await (await quiz.connect(player3).register(quizId)).wait();
  log(colors.green, '✓ Player 3 registered');
  
  // Step 5: Wait for game start
  section('⏰ STEP 5: Wait for Game Start');
  
  const timeUntilStart = startTime - Math.floor(Date.now() / 1000);
  if (timeUntilStart > 0) {
    log(colors.yellow, `Waiting ${timeUntilStart} seconds for game to start...`);
    await sleep(timeUntilStart * 1000);
  }
  
  log(colors.green, '✓ Game started!');
  
  // Step 6: Commit answers
  section('🔐 STEP 6: Commit Answers');
  
  // Player answers (with different correctness)
  const player1Answers = ["Paris", "42", "Ethereum"]; // All correct
  const player2Answers = ["London", "42", "Ethereum"]; // 2 correct
  const player3Answers = ["Paris", "99", "Bitcoin"]; // 1 correct
  
  const commitSalt = "player_salt_";
  
  log(colors.yellow, 'Players committing answers...');
  
  // Player 1 commits
  const p1Commitment = ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ["string[]", "bytes32"],
      [player1Answers, ethers.id(commitSalt + "1")]
    )
  );
  await (await quiz.connect(player1).commitAnswer(quizId, p1Commitment)).wait();
  log(colors.green, '✓ Player 1 committed (3/3 correct answers)');
  
  // Player 2 commits
  const p2Commitment = ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ["string[]", "bytes32"],
      [player2Answers, ethers.id(commitSalt + "2")]
    )
  );
  await (await quiz.connect(player2).commitAnswer(quizId, p2Commitment)).wait();
  log(colors.green, '✓ Player 2 committed (2/3 correct answers)');
  
  // Player 3 commits
  const p3Commitment = ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ["string[]", "bytes32"],
      [player3Answers, ethers.id(commitSalt + "3")]
    )
  );
  await (await quiz.connect(player3).commitAnswer(quizId, p3Commitment)).wait();
  log(colors.green, '✓ Player 3 committed (1/3 correct answers)');
  
  // Step 7: Wait for commit deadline
  section('⏰ STEP 7: Wait for Commit Deadline');
  
  const timeUntilCommitEnd = commitDeadline - Math.floor(Date.now() / 1000) + 5;
  if (timeUntilCommitEnd > 0) {
    log(colors.yellow, `Waiting ${timeUntilCommitEnd} seconds...`);
    await sleep(timeUntilCommitEnd * 1000);
  }
  
  log(colors.green, '✓ Commit period ended');
  
  // Step 8: Reveal solution
  section('🔓 STEP 8: Reveal Solution (Admin)');
  
  log(colors.yellow, 'Admin revealing correct answers...');
  
  const solutionAnswers = questions.map(q => q.answer);
  const solutionSalts = questions.map(q => ethers.id(q.salt));
  
  await (await quiz.revealSolution(quizId, solutionAnswers, solutionSalts)).wait();
  
  log(colors.green, '✓ Solution revealed!');
  log(colors.blue, '  Answers:', solutionAnswers.join(', '));
  
  // Step 9: Players reveal their answers
  section('🎯 STEP 9: Players Reveal Answers');
  
  log(colors.yellow, 'Players revealing...');
  
  await (await quiz.connect(player1).revealAnswer(quizId, player1Answers, ethers.id(commitSalt + "1"))).wait();
  const score1 = await quiz.correctAnswers(quizId, player1.address);
  log(colors.green, `✓ Player 1 revealed - Score: ${score1}/3`);
  
  await (await quiz.connect(player2).revealAnswer(quizId, player2Answers, ethers.id(commitSalt + "2"))).wait();
  const score2 = await quiz.correctAnswers(quizId, player2.address);
  log(colors.green, `✓ Player 2 revealed - Score: ${score2}/3`);
  
  await (await quiz.connect(player3).revealAnswer(quizId, player3Answers, ethers.id(commitSalt + "3"))).wait();
  const score3 = await quiz.correctAnswers(quizId, player3.address);
  log(colors.green, `✓ Player 3 revealed - Score: ${score3}/3`);
  
  // Step 10: Wait for reveal deadline
  section('⏰ STEP 10: Wait for Reveal Deadline');
  
  const timeUntilRevealEnd = revealDeadline - Math.floor(Date.now() / 1000) + 5;
  if (timeUntilRevealEnd > 0) {
    log(colors.yellow, `Waiting ${timeUntilRevealEnd} seconds...`);
    await sleep(timeUntilRevealEnd * 1000);
  }
  
  log(colors.green, '✓ Reveal period ended');
  
  // Step 11: Finalize winners
  section('🏆 STEP 11: Finalize Winners');
  
  log(colors.yellow, 'Finalizing winners...');
  await (await quiz.finalizeWinners(quizId)).wait();
  
  const winner1 = await quiz.isWinner(quizId, player1.address);
  const winner2 = await quiz.isWinner(quizId, player2.address);
  const winner3 = await quiz.isWinner(quizId, player3.address);
  
  log(colors.green, '✓ Winners finalized!');
  log(winner1 ? colors.green : colors.red, `  Player 1: ${winner1 ? 'WINNER 🎉' : 'Not winner'}`);
  log(winner2 ? colors.green : colors.red, `  Player 2: ${winner2 ? 'WINNER 🎉' : 'Not winner'}`);
  log(winner3 ? colors.green : colors.red, `  Player 3: ${winner3 ? 'WINNER 🎉' : 'Not winner'}`);
  
  // Step 12: Claim prizes
  section('💰 STEP 12: Winners Claim Prizes');
  
  if (winner1) {
    log(colors.yellow, 'Player 1 claiming...');
    const balBefore = await mockUSDT.balanceOf(player1.address);
    await (await quiz.connect(player1).claim(quizId, tokenAddress, player1.address)).wait();
    const balAfter = await mockUSDT.balanceOf(player1.address);
    const prize = balAfter - balBefore;
    log(colors.green, `✓ Player 1 claimed ${ethers.formatUnits(prize, 6)} USDT`);
  }
  
  if (winner2) {
    log(colors.yellow, 'Player 2 claiming...');
    const balBefore = await mockUSDT.balanceOf(player2.address);
    await (await quiz.connect(player2).claim(quizId, tokenAddress, player2.address)).wait();
    const balAfter = await mockUSDT.balanceOf(player2.address);
    const prize = balAfter - balBefore;
    log(colors.green, `✓ Player 2 claimed ${ethers.formatUnits(prize, 6)} USDT`);
  }
  
  // Final summary
  section('📊 FINAL SUMMARY');
  
  const quizData = await quiz.quizzes(quizId);
  
  log(colors.cyan, 'Quiz Stats:');
  log(colors.blue, '  Total Registered:', quizData.registeredCount.toString());
  log(colors.blue, '  Winners:', quizData.winnersCount.toString());
  log(colors.blue, '  Total Pool:', ethers.formatUnits(quizData.totalCommitted, 6), 'USDT');
  log(colors.blue, '  Admin Fee:', ethers.formatUnits(quizData.adminFeeAmount, 6), 'USDT');
  log(colors.blue, '  Claimed:', ethers.formatUnits(quizData.claimedOut, 6), 'USDT');
  
  section('✅ LIVE E2E TEST COMPLETE!');
  
  log(colors.green, '🎉 Full game cycle completed successfully on Arbitrum Sepolia!');
  log(colors.blue, '\n📍 View on Arbiscan:');
  log(colors.blue, `   https://sepolia.arbiscan.io/address/${DEPLOYED_PROXY}`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('\n❌ TEST FAILED!');
    console.error(error);
    process.exit(1);
  });
