/**
 * Admin Script: Create Daily Quizzes
 * Creates 12 quizzes (one every 2 hours) for the next 24 hours
 * Run: npx hardhat run scripts/createDailyQuizzes.ts --network <network>
 */

import { ethers } from "hardhat";
import { keccak256, toUtf8Bytes } from "ethers";

// Configuration
const CONFIG = {
  // Token configuration (update per chain)
  USDT_ADDRESS: "0x55d398326f99059fF775485246999027B3197955", // BSC Mainnet USDT
  ENTRY_FEE: ethers.parseUnits("1", 6), // 1 USDT (6 decimals)
  
  // Timing configuration
  GAME_DURATION: 100, // 100 seconds game
  REVEAL_WINDOW: 3600, // 1 hour to reveal
  CLAIM_WINDOW: 86400, // 24 hours to claim
  
  // Schedule: Every 2 hours
  HOURS: [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22],
  
  // Question configuration
  QUESTIONS_PER_QUIZ: 10,
};

/**
 * Generate commit hash for a question
 */
function generateQuestionCommit(answer: string, salt: string): string {
  return keccak256(toUtf8Bytes(answer + salt));
}

/**
 * Fetch questions from backend API
 */
async function fetchQuestionsFromBackend(category: string, count: number) {
  const API_BASE = process.env.BACKEND_API_URL || "http://localhost:8001";
  
  try {
    const response = await fetch(`${API_BASE}/admin/quizzes?category=${category}&limit=${count}`, {
      headers: {
        'Authorization': `Bearer ${process.env.ADMIN_TOKEN || 'admin_secret_xyz123'}`
      }
    });
    
    if (!response.ok) {
      throw new Error(`API error: ${response.statusText}`);
    }
    
    const data = await response.json();
    return data.questions || [];
  } catch (error) {
    console.warn(`Could not fetch from backend: ${error}`);
    return null;
  }
}

/**
 * Generate mock questions (fallback if backend unavailable)
 */
function generateMockQuestions(count: number) {
  const questions = [];
  
  for (let i = 0; i < count; i++) {
    const answer = `Answer${i + 1}`;
    const salt = ethers.hexlify(ethers.randomBytes(32));
    const commit = generateQuestionCommit(answer, salt);
    
    questions.push({
      text: `Question ${i + 1}`,
      answer,
      salt,
      commit,
    });
  }
  
  return questions;
}

/**
 * Get questions with commit hashes
 */
async function getQuestions(category: string = "general") {
  // Try to fetch from backend first
  const backendQuestions = await fetchQuestionsFromBackend(category, CONFIG.QUESTIONS_PER_QUIZ);
  
  if (backendQuestions && backendQuestions.length >= CONFIG.QUESTIONS_PER_QUIZ) {
    console.log(`✓ Fetched ${backendQuestions.length} questions from backend`);
    return backendQuestions;
  }
  
  // Fallback to mock questions
  console.log(`⚠ Using mock questions (backend unavailable)`);
  return generateMockQuestions(CONFIG.QUESTIONS_PER_QUIZ);
}

/**
 * Create a single quiz
 */
async function createQuiz(
  contract: any,
  startTime: number,
  questionCommits: string[],
  dryRun: boolean = false
) {
  const commitDeadline = startTime + CONFIG.GAME_DURATION;
  const revealDeadline = commitDeadline + CONFIG.REVEAL_WINDOW;
  const claimDeadline = revealDeadline + CONFIG.CLAIM_WINDOW;
  
  console.log(`\n📝 Quiz Configuration:`);
  console.log(`   Token: ${CONFIG.USDT_ADDRESS}`);
  console.log(`   Entry Fee: ${ethers.formatUnits(CONFIG.ENTRY_FEE, 6)} USDT`);
  console.log(`   Start: ${new Date(startTime * 1000).toLocaleString()}`);
  console.log(`   Commit Deadline: ${new Date(commitDeadline * 1000).toLocaleString()}`);
  console.log(`   Questions: ${questionCommits.length}`);
  
  if (dryRun) {
    console.log(`   🔸 DRY RUN - Not submitting transaction`);
    return null;
  }
  
  try {
    const tx = await contract.createQuiz(
      CONFIG.USDT_ADDRESS,
      CONFIG.ENTRY_FEE,
      startTime,
      commitDeadline,
      revealDeadline,
      claimDeadline,
      questionCommits
    );
    
    console.log(`   📤 Transaction submitted: ${tx.hash}`);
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
    
    console.log(`   ✅ Quiz created! ID: ${quizId}`);
    return { quizId, txHash: tx.hash, receipt };
  } catch (error: any) {
    console.error(`   ❌ Failed to create quiz: ${error.message}`);
    throw error;
  }
}

/**
 * Main function
 */
async function main() {
  console.log("=" .repeat(60));
  console.log("🎮 Creating Daily Quizzes - 12 games every 2 hours");
  console.log("=" .repeat(60));
  
  // Get contract
  const contractAddress = process.env.CONTRACT_ADDRESS;
  if (!contractAddress) {
    throw new Error("CONTRACT_ADDRESS not set in environment");
  }
  
  const Contract = await ethers.getContractFactory("CryptoQuizzes");
  const contract = Contract.attach(contractAddress);
  
  console.log(`\n📍 Contract: ${contractAddress}`);
  
  // Check if we're in dry-run mode
  const dryRun = process.env.DRY_RUN === "true";
  if (dryRun) {
    console.log(`\n⚠️  DRY RUN MODE - No transactions will be submitted\n`);
  }
  
  // Get current time
  const now = Math.floor(Date.now() / 1000);
  const currentDate = new Date();
  currentDate.setHours(0, 0, 0, 0);
  const startOfDay = Math.floor(currentDate.getTime() / 1000);
  
  const results = [];
  
  // Create quizzes for each scheduled hour
  for (const hour of CONFIG.HOURS) {
    const scheduleTime = startOfDay + (hour * 3600);
    
    // Only create future quizzes
    if (scheduleTime <= now) {
      console.log(`\n⏭️  Skipping ${hour}:00 (already passed)`);
      continue;
    }
    
    console.log(`\n🕐 Creating quiz for ${hour}:00`);
    
    // Fetch questions for this quiz
    const questions = await getQuestions("general");
    const questionCommits = questions.map((q: any) => q.commit);
    
    try {
      const result = await createQuiz(contract, scheduleTime, questionCommits, dryRun);
      
      results.push({
        hour,
        scheduleTime,
        quizId: result?.quizId,
        txHash: result?.txHash,
        success: true,
      });
      
      // Wait 2 seconds between transactions to avoid nonce issues
      if (!dryRun && CONFIG.HOURS.indexOf(hour) < CONFIG.HOURS.length - 1) {
        console.log(`   ⏳ Waiting 2s before next quiz...`);
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    } catch (error) {
      results.push({
        hour,
        scheduleTime,
        error: error instanceof Error ? error.message : String(error),
        success: false,
      });
    }
  }
  
  // Summary
  console.log("\n" + "=".repeat(60));
  console.log("📊 Summary");
  console.log("=".repeat(60));
  
  const successful = results.filter(r => r.success).length;
  const failed = results.filter(r => !r.success).length;
  
  console.log(`✅ Successful: ${successful}`);
  console.log(`❌ Failed: ${failed}`);
  console.log(`📋 Total: ${results.length}`);
  
  if (successful > 0) {
    console.log(`\n📝 Created Quizzes:`);
    results
      .filter(r => r.success)
      .forEach(r => {
        const time = new Date(r.scheduleTime * 1000).toLocaleTimeString();
        console.log(`   ${r.hour}:00 (${time}) - Quiz ID: ${r.quizId} - Tx: ${r.txHash?.slice(0, 10)}...`);
      });
  }
  
  if (failed > 0) {
    console.log(`\n❌ Failed Quizzes:`);
    results
      .filter(r => !r.success)
      .forEach(r => {
        console.log(`   ${r.hour}:00 - Error: ${r.error}`);
      });
  }
  
  console.log("\n" + "=".repeat(60));
  console.log("🎉 Daily quiz creation complete!");
  console.log("=".repeat(60));
}

// Run
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
