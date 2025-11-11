/**
 * ORCHESTRATED TESTNET SIMULATION
 * 
 * This script simulates a complete game flow with multiple players:
 * 1. Creates up to 20 test wallets
 * 2. Distributes ETH (for gas) and USDT (for entry) to each
 * 3. Creates a quiz with 10 questions
 * 4. Registers all wallets to the quiz
 * 5. Commits answers (varying accuracy to create winners/losers)
 * 6. Reveals answers
 * 7. Finalizes and distributes prizes
 * 8. Shows complete results
 * 
 * EXACTLY how it will work on mainnet!
 */

const { ethers } = require("hardhat");
const crypto = require("crypto");

// Configuration
const NUM_PLAYERS = 10; // Number of test wallets to create (reduced for low ETH)
const ETH_PER_WALLET = "0.005"; // ETH for gas fees (reduced)
const USDT_PER_WALLET = "2"; // 2 USDT per wallet
const ENTRY_FEE = "1"; // 1 USDT entry fee

// Contract addresses
const PROXY_ADDRESS = "0x133B5ba43Acc380dCD6F9981a2cd985871c8b9Dd";
const USDT_ADDRESS = "0x5976EFa5Bec250546093b30f122ef1F2e6B69d53";

// Quiz questions (10 questions as configured)
const QUESTIONS = [
  { question: "What is Bitcoin's max supply?", correctAnswer: 0, options: ["21M", "100M", "Unlimited", "1B"] },
  { question: "Who created Ethereum?", correctAnswer: 1, options: ["Satoshi", "Vitalik", "CZ", "SBF"] },
  { question: "What is a smart contract?", correctAnswer: 2, options: ["Paper", "Email", "Code", "Phone"] },
  { question: "What does DeFi stand for?", correctAnswer: 0, options: ["Decentralized Finance", "Digital Finance", "Defi Protocol", "None"] },
  { question: "What is gas?", correctAnswer: 1, options: ["Fuel", "Transaction fee", "Token", "Chain"] },
  { question: "What is a wallet?", correctAnswer: 2, options: ["Bank", "App", "Digital storage", "Website"] },
  { question: "What is staking?", correctAnswer: 0, options: ["Locking tokens", "Trading", "Mining", "Selling"] },
  { question: "What is a DAO?", correctAnswer: 3, options: ["Token", "Chain", "Contract", "Org"] },
  { question: "What is Layer 2?", correctAnswer: 1, options: ["New chain", "Scaling solution", "Token", "Wallet"] },
  { question: "What is NFT?", correctAnswer: 2, options: ["Token", "Coin", "Non-fungible token", "Network"] },
];

// Player performance profiles (to simulate realistic distribution)
const PROFILES = {
  EXPERT: { accuracy: 1.0, speed: "fast" },      // 100% correct, fast
  GOOD: { accuracy: 0.8, speed: "medium" },       // 80% correct
  AVERAGE: { accuracy: 0.6, speed: "medium" },    // 60% correct
  POOR: { accuracy: 0.4, speed: "slow" },         // 40% correct
  RANDOM: { accuracy: 0.2, speed: "slow" },       // 20% correct
};

async function main() {
  console.log("\n🎮 ORCHESTRATED TESTNET SIMULATION");
  console.log("=" .repeat(60));
  
  const [admin] = await ethers.getSigners();
  console.log(`\n👤 Admin: ${admin.address}`);
  
  // Get contract instances
  const quiz = await ethers.getContractAt("CryptoQuizzes", PROXY_ADDRESS);
  const usdt = await ethers.getContractAt(
    [
      "function transfer(address,uint256) returns(bool)", 
      "function approve(address,uint256) returns(bool)",
      "function balanceOf(address) view returns(uint256)", 
      "function decimals() view returns(uint8)"
    ],
    USDT_ADDRESS
  );
  
  console.log(`\n📋 Contract: ${PROXY_ADDRESS}`);
  console.log(`💰 Test USDT: ${USDT_ADDRESS}`);
  
  // Check admin balances
  const adminEthBalance = await ethers.provider.getBalance(admin.address);
  const adminUsdtBalance = await usdt.balanceOf(admin.address);
  console.log(`\n💎 Admin Balances:`);
  console.log(`   ETH: ${ethers.formatEther(adminEthBalance)} ETH`);
  console.log(`   USDT: ${ethers.formatUnits(adminUsdtBalance, 6)} USDT`);
  
  // Step 1: Create test wallets
  console.log(`\n\n📝 STEP 1: Creating ${NUM_PLAYERS} Test Wallets`);
  console.log("-".repeat(60));
  
  const players = [];
  const profileDistribution = [
    ...Array(1).fill(PROFILES.EXPERT),    // 1 expert (10%)
    ...Array(2).fill(PROFILES.GOOD),      // 2 good (20%)
    ...Array(4).fill(PROFILES.AVERAGE),   // 4 average (40%)
    ...Array(2).fill(PROFILES.POOR),      // 2 poor (20%)
    ...Array(1).fill(PROFILES.RANDOM),    // 1 random (10%)
  ];
  
  for (let i = 0; i < NUM_PLAYERS; i++) {
    const wallet = ethers.Wallet.createRandom().connect(ethers.provider);
    const profile = profileDistribution[i] || PROFILES.AVERAGE;
    
    players.push({
      wallet,
      address: wallet.address,
      profile,
      answers: [],
      commitHash: null,
      salt: null,
      score: 0,
      rank: 0,
    });
    
    console.log(`   ${i + 1}. ${wallet.address.slice(0, 10)}... (${getProfileName(profile)})`);
  }
  
  // Step 2: Distribute ETH and USDT
  console.log(`\n\n💸 STEP 2: Distributing Funds to ${NUM_PLAYERS} Wallets`);
  console.log("-".repeat(60));
  
  const ethAmount = ethers.parseEther(ETH_PER_WALLET);
  const usdtAmount = ethers.parseUnits(USDT_PER_WALLET, 6);
  
  console.log(`   Sending ${ETH_PER_WALLET} ETH + ${USDT_PER_WALLET} USDT to each wallet...`);
  
  for (let i = 0; i < players.length; i++) {
    const player = players[i];
    
    // Send ETH
    const ethTx = await admin.sendTransaction({
      to: player.address,
      value: ethAmount,
    });
    await ethTx.wait();
    
    // Send USDT
    const usdtTx = await usdt.transfer(player.address, usdtAmount);
    await usdtTx.wait();
    
    console.log(`   ✅ ${i + 1}/${NUM_PLAYERS} - ${player.address.slice(0, 10)}...`);
  }
  
  console.log(`\n   ✅ All wallets funded!`);
  
  // Step 3: Create Quiz
  console.log(`\n\n📚 STEP 3: Creating Quiz with 10 Questions`);
  console.log("-".repeat(60));
  
  const now = Math.floor(Date.now() / 1000);
  const quizStart = now + 150;                   // Start in 2.5 minutes (must be >120s)
  const commitDeadline = quizStart + 300;        // 5 minutes to commit
  const revealDeadline = commitDeadline + 180;   // 3 minutes to reveal
  const claimDeadline = revealDeadline + 3600;   // 1 hour to claim
  
  // Create question commits (keccak256 of correct answers + salt)
  const questionCommits = QUESTIONS.map((q, i) => {
    const answer = q.correctAnswer;
    const salt = ethers.id(`question${i}salt`);
    return ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["uint8", "bytes32"],
        [answer, salt]
      )
    );
  });
  
  const entryFee = ethers.parseUnits(ENTRY_FEE, 6);
  
  console.log(`   Entry Fee: ${ENTRY_FEE} USDT`);
  console.log(`   Questions: ${QUESTIONS.length}`);
  console.log(`   Start: ${new Date(quizStart * 1000).toLocaleTimeString()}`);
  console.log(`   Commit Deadline: ${new Date(commitDeadline * 1000).toLocaleTimeString()}`);
  console.log(`   Reveal Deadline: ${new Date(revealDeadline * 1000).toLocaleTimeString()}`);
  
  const createTx = await quiz.createQuiz(
    USDT_ADDRESS,
    entryFee,
    quizStart,
    commitDeadline,
    revealDeadline,
    claimDeadline,
    questionCommits
  );
  await createTx.wait();
  
  const quizId = await quiz.quizCount();
  console.log(`\n   ✅ Quiz created! ID: ${quizId}`);
  
  // Step 4: Register all players
  console.log(`\n\n🎫 STEP 4: Registering ${NUM_PLAYERS} Players`);
  console.log("-".repeat(60));
  
  for (let i = 0; i < players.length; i++) {
    const player = players[i];
    const playerUsdt = usdt.connect(player.wallet);
    const playerQuiz = quiz.connect(player.wallet);
    
    // Approve USDT spending
    const approveTx = await playerUsdt.approve(PROXY_ADDRESS, entryFee);
    await approveTx.wait();
    
    // Register for quiz
    const registerTx = await playerQuiz.register(quizId);
    await registerTx.wait();
    
    console.log(`   ✅ ${i + 1}/${NUM_PLAYERS} - ${player.address.slice(0, 10)}... registered`);
  }
  
  console.log(`\n   ✅ All players registered! Prize pool: ${NUM_PLAYERS} USDT`);
  
  // Step 5: Wait for quiz to start
  console.log(`\n\n⏳ STEP 5: Waiting for Quiz to Start...`);
  console.log("-".repeat(60));
  console.log(`   Waiting until ${new Date(quizStart * 1000).toLocaleTimeString()}...`);
  
  await waitUntil(quizStart);
  console.log(`   ✅ Quiz started!`);
  
  // Step 6: Generate and commit answers
  console.log(`\n\n🎯 STEP 6: Players Committing Answers`);
  console.log("-".repeat(60));
  
  for (let i = 0; i < players.length; i++) {
    const player = players[i];
    const playerQuiz = quiz.connect(player.wallet);
    
    // Generate answers based on player profile
    player.answers = generateAnswers(QUESTIONS, player.profile);
    player.salt = ethers.id(`player${i}salt${Date.now()}`);
    
    // Calculate score for display
    player.score = player.answers.filter((ans, idx) => ans === QUESTIONS[idx].correctAnswer).length;
    
    // Create commit hash
    const encodedAnswers = ethers.AbiCoder.defaultAbiCoder().encode(
      ["uint8[]"],
      [player.answers]
    );
    player.commitHash = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["bytes", "bytes32"],
        [encodedAnswers, player.salt]
      )
    );
    
    // Commit answers with simulated delay (fast, medium, slow)
    await simulateDelay(player.profile.speed);
    
    const commitTx = await playerQuiz.commitAnswers(quizId, player.commitHash);
    await commitTx.wait();
    
    console.log(`   ✅ ${i + 1}/${NUM_PLAYERS} - ${player.address.slice(0, 10)}... (${player.score}/10 correct, ${player.profile.speed})`);
  }
  
  console.log(`\n   ✅ All answers committed!`);
  
  // Step 7: Wait for commit deadline
  console.log(`\n\n⏳ STEP 7: Waiting for Commit Deadline...`);
  console.log("-".repeat(60));
  await waitUntil(commitDeadline);
  console.log(`   ✅ Commit phase ended!`);
  
  // Step 8: Reveal answers
  console.log(`\n\n🔓 STEP 8: Players Revealing Answers`);
  console.log("-".repeat(60));
  
  for (let i = 0; i < players.length; i++) {
    const player = players[i];
    const playerQuiz = quiz.connect(player.wallet);
    
    const revealTx = await playerQuiz.revealAnswers(quizId, player.answers, player.salt);
    await revealTx.wait();
    
    console.log(`   ✅ ${i + 1}/${NUM_PLAYERS} - ${player.address.slice(0, 10)}... revealed (${player.score}/10)`);
  }
  
  console.log(`\n   ✅ All answers revealed!`);
  
  // Step 9: Finalize quiz
  console.log(`\n\n🏆 STEP 9: Finalizing Winners`);
  console.log("-".repeat(60));
  
  const finalizeTx = await quiz.finalizeQuiz(quizId);
  await finalizeTx.wait();
  
  // Get quiz info
  const quizInfo = await quiz.quizzes(quizId);
  const winnerCount = Number(quizInfo.winnerCount);
  
  console.log(`   ✅ Quiz finalized!`);
  console.log(`   🎉 Winners: ${winnerCount}`);
  
  // Step 10: Display results
  console.log(`\n\n📊 STEP 10: Final Results`);
  console.log("=".repeat(60));
  
  // Get all participants and their scores
  const results = [];
  for (const player of players) {
    const participant = await quiz.participants(quizId, player.address);
    results.push({
      address: player.address,
      score: Number(participant.correctCount),
      profile: player.profile,
      winner: participant.hasWon,
    });
  }
  
  // Sort by score descending
  results.sort((a, b) => b.score - a.score);
  
  console.log(`\n🏅 LEADERBOARD:`);
  console.log("-".repeat(60));
  results.forEach((r, i) => {
    const rank = i + 1;
    const medal = r.winner ? "🏆" : "  ";
    const profileName = getProfileName(r.profile);
    console.log(`   ${medal} ${rank}. ${r.address.slice(0, 10)}... - ${r.score}/10 (${profileName})`);
  });
  
  // Step 11: Winners claim rewards
  console.log(`\n\n💰 STEP 11: Winners Claiming Rewards`);
  console.log("-".repeat(60));
  
  const winners = results.filter(r => r.winner);
  
  for (let i = 0; i < winners.length; i++) {
    const winner = winners[i];
    const winnerPlayer = players.find(p => p.address === winner.address);
    const playerQuiz = quiz.connect(winnerPlayer.wallet);
    
    // Get balance before
    const balanceBefore = await usdt.balanceOf(winner.address);
    
    // Claim rewards
    const claimTx = await playerQuiz.claimWinnings(quizId);
    await claimTx.wait();
    
    // Get balance after
    const balanceAfter = await usdt.balanceOf(winner.address);
    const reward = balanceAfter - balanceBefore;
    
    console.log(`   ✅ ${i + 1}/${winners.length} - ${winner.address.slice(0, 10)}... claimed ${ethers.formatUnits(reward, 6)} USDT`);
  }
  
  // Final summary
  console.log(`\n\n🎊 TEST COMPLETE - SUMMARY`);
  console.log("=".repeat(60));
  console.log(`   Total Players: ${NUM_PLAYERS}`);
  console.log(`   Winners: ${winners.length} (${Math.round(winners.length / NUM_PLAYERS * 100)}%)`);
  console.log(`   Prize Pool: ${NUM_PLAYERS} USDT`);
  console.log(`   Platform Fee: ${NUM_PLAYERS * 0.05} USDT (5%)`);
  console.log(`   Distributed: ${(NUM_PLAYERS * 0.95).toFixed(2)} USDT (95%)`);
  
  console.log(`\n✅ Orchestrated test completed successfully!`);
  console.log(`   This is EXACTLY how it will work on mainnet! 🚀\n`);
}

// Helper functions
function generateAnswers(questions, profile) {
  return questions.map((q, i) => {
    const random = Math.random();
    if (random < profile.accuracy) {
      return q.correctAnswer; // Correct answer
    } else {
      // Random wrong answer
      let wrong = Math.floor(Math.random() * 4);
      while (wrong === q.correctAnswer) {
        wrong = Math.floor(Math.random() * 4);
      }
      return wrong;
    }
  });
}

function getProfileName(profile) {
  for (const [name, prof] of Object.entries(PROFILES)) {
    if (prof === profile) return name;
  }
  return "UNKNOWN";
}

async function simulateDelay(speed) {
  const delays = { fast: 100, medium: 500, slow: 1000 };
  await new Promise(resolve => setTimeout(resolve, delays[speed] || 500));
}

async function waitUntil(timestamp) {
  while (Math.floor(Date.now() / 1000) < timestamp) {
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
}

// Run the orchestrated test
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
