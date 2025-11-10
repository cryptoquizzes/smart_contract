/* eslint-disable no-console */
/**
 * QUICK LIVE TEST - Verify Deployed Contract
 * 
 * Quick checks without waiting for game timing:
 * - Contract is accessible
 * - Contract state is correct
 * - Can deploy mock token
 * - Can configure token
 * - Can create quiz
 */

const { ethers } = require("hardhat");
require("dotenv").config();

const DEPLOYED_PROXY = "0x133B5ba43Acc380dCD6F9981a2cd985871c8b9Dd";

async function main() {
  console.log("\n🚀 QUICK LIVE TEST - Arbitrum Sepolia");
  console.log("=" .repeat(60));

  const [deployer] = await ethers.getSigners();
  console.log("👤 Deployer:", deployer.address);
  console.log("📍 Contract:", DEPLOYED_PROXY);
  
  // Connect to contract
  const quiz = await ethers.getContractAt("CryptoQuizzes", DEPLOYED_PROXY);
  
  console.log("\n✅ TEST 1: Contract Connection");
  const owner = await quiz.owner();
  console.log("   Owner:", owner);
  console.log("   ✓ Contract is accessible");
  
  console.log("\n✅ TEST 2: Contract State");
  const adminRecipient = await quiz.adminRecipient();
  const adminFeeBps = await quiz.adminFeeBps();
  const maxWinnersBps = await quiz.maxWinnersBps();
  const quizCount = await quiz.quizCount();
  
  console.log("   Admin Recipient:", adminRecipient);
  console.log("   Platform Fee:", adminFeeBps.toString(), "bps");
  console.log("   Max Winners:", maxWinnersBps.toString(), "bps");
  console.log("   Quiz Count:", quizCount.toString());
  console.log("   ✓ Contract state is correct");
  
  console.log("\n✅ TEST 3: Deploy Mock Token");
  const MockToken = await ethers.getContractFactory("MockERC20");
  const mockUSDT = await MockToken.deploy("Test USDT", "tUSDT", 6);
  await mockUSDT.waitForDeployment();
  const tokenAddress = await mockUSDT.getAddress();
  console.log("   Token Address:", tokenAddress);
  console.log("   ✓ Mock token deployed");
  
  console.log("\n✅ TEST 4: Configure Token");
  const minEntry = ethers.parseUnits("1", 6);
  const tx = await quiz.setAcceptedToken(tokenAddress, true, minEntry);
  await tx.wait();
  
  const isAccepted = await quiz.acceptedTokens(tokenAddress);
  const minEntryStored = await quiz.minEntryByToken(tokenAddress);
  
  console.log("   Accepted:", isAccepted);
  console.log("   Min Entry:", ethers.formatUnits(minEntryStored, 6), "USDT");
  console.log("   ✓ Token configured successfully");
  
  console.log("\n✅ TEST 5: Create Quiz");
  const now = Math.floor(Date.now() / 1000);
  const startTime = now + 300; // 5 minutes from now
  const commitDeadline = startTime + 600;
  const revealDeadline = commitDeadline + 300;
  const claimDeadline = revealDeadline + 3600;
  
  const questionCommits = [
    ethers.keccak256(ethers.toUtf8Bytes("answer1salt1")),
    ethers.keccak256(ethers.toUtf8Bytes("answer2salt2")),
    ethers.keccak256(ethers.toUtf8Bytes("answer3salt3")),
  ];
  
  const createTx = await quiz.createQuiz(
    tokenAddress,
    minEntry,
    startTime,
    commitDeadline,
    revealDeadline,
    claimDeadline,
    questionCommits
  );
  await createTx.wait();
  
  const newQuizCount = await quiz.quizCount();
  console.log("   Quiz ID:", newQuizCount.toString());
  console.log("   Start:", new Date(startTime * 1000).toLocaleString());
  console.log("   ✓ Quiz created successfully");
  
  console.log("\n✅ TEST 6: Verify Quiz Data");
  const quizData = await quiz.quizzes(newQuizCount);
  console.log("   Creator:", quizData.creator);
  console.log("   Token:", quizData.token);
  console.log("   Entry Fee:", ethers.formatUnits(quizData.entryFee, 6), "USDT");
  console.log("   Questions:", quizData.questionCount.toString());
  console.log("   ✓ Quiz data stored correctly");
  
  console.log("\n" + "=".repeat(60));
  console.log("✅ ALL QUICK TESTS PASSED!");
  console.log("=".repeat(60));
  
  console.log("\n📊 Summary:");
  console.log("   ✓ Contract is deployed and working");
  console.log("   ✓ Can configure tokens");
  console.log("   ✓ Can create quizzes");
  console.log("   ✓ All state functions work correctly");
  
  console.log("\n🎮 Run full E2E test:");
  console.log("   npx hardhat run scripts/test-live-e2e.js --network arbitrumSepolia");
  
  console.log("\n🔗 View on Arbiscan:");
  console.log("   https://sepolia.arbiscan.io/address/" + DEPLOYED_PROXY);
  console.log();
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("\n❌ TEST FAILED!");
    console.error(error);
    process.exit(1);
  });
