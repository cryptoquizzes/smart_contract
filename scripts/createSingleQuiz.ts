/**
 * Admin Script: Create Single Quiz
 * Creates one quiz for testing or manual scheduling
 * Run: npx hardhat run scripts/createSingleQuiz.ts --network <network>
 */

import { ethers } from "hardhat";
import { keccak256, toUtf8Bytes } from "ethers";

async function main() {
  // Configuration
  const USDT_ADDRESS = process.env.TOKEN_ADDRESS || "0x55d398326f99059fF775485246999027B3197955";
  const ENTRY_FEE = ethers.parseUnits(process.env.ENTRY_FEE || "1", 6);
  const START_DELAY_MINUTES = parseInt(process.env.START_DELAY_MINUTES || "10");
  const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS;
  
  if (!CONTRACT_ADDRESS) {
    throw new Error("CONTRACT_ADDRESS not set");
  }
  
  console.log("🎮 Creating Single Quiz");
  console.log("=".repeat(50));
  
  // Get contract
  const Contract = await ethers.getContractFactory("CryptoQuizzes");
  const contract = Contract.attach(CONTRACT_ADDRESS);
  
  // Calculate timing
  const now = Math.floor(Date.now() / 1000);
  const start = now + (START_DELAY_MINUTES * 60);
  const commitDeadline = start + 100; // 100 seconds game
  const revealDeadline = commitDeadline + 3600; // 1 hour to reveal
  const claimDeadline = revealDeadline + 86400; // 24 hours to claim
  
  // Generate mock question commits
  const questionCommits = [];
  const questions = [];
  
  for (let i = 0; i < 10; i++) {
    const answer = `TestAnswer${i + 1}`;
    const salt = ethers.hexlify(ethers.randomBytes(32));
    const commit = keccak256(toUtf8Bytes(answer + salt));
    
    questionCommits.push(commit);
    questions.push({ answer, salt, commit });
  }
  
  console.log(`Token: ${USDT_ADDRESS}`);
  console.log(`Entry Fee: ${ethers.formatUnits(ENTRY_FEE, 6)} USDT`);
  console.log(`Start: ${new Date(start * 1000).toLocaleString()}`);
  console.log(`Questions: ${questionCommits.length}`);
  console.log();
  
  // Create quiz
  console.log("📤 Submitting transaction...");
  const tx = await contract.createQuiz(
    USDT_ADDRESS,
    ENTRY_FEE,
    start,
    commitDeadline,
    revealDeadline,
    claimDeadline,
    questionCommits
  );
  
  console.log(`Tx Hash: ${tx.hash}`);
  console.log("⏳ Waiting for confirmation...");
  
  const receipt = await tx.wait();
  
  // Extract quizId from event
  const event = receipt.logs.find((log: any) => {
    try {
      const parsed = contract.interface.parseLog(log);
      return parsed?.name === "QuizCreated";
    } catch {
      return false;
    }
  });
  
  const quizId = event ? contract.interface.parseLog(event)?.args.quizId : null;
  
  console.log();
  console.log("✅ Quiz Created!");
  console.log("=".repeat(50));
  console.log(`Quiz ID: ${quizId}`);
  console.log(`Tx: ${tx.hash}`);
  console.log();
  console.log("📝 Question Details (save these for revealing):");
  questions.forEach((q, i) => {
    console.log(`Q${i + 1}: answer="${q.answer}", salt="${q.salt}"`);
  });
  console.log();
  console.log("🎮 Game starts in", START_DELAY_MINUTES, "minutes!");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
