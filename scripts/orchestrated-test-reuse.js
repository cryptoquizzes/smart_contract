/**
 * ORCHESTRATED TESTNET SIMULATION - REUSES WALLETS
 * Saves wallets to file and reuses them to avoid wasting ETH
 */

const { ethers } = require("hardhat");
const fs = require("fs");
const path = require("path");

// Configuration
const NUM_PLAYERS = 10;
const WALLETS_FILE = path.join(__dirname, "test-wallets.json");

// Contract addresses
const PROXY_ADDRESS = "0x133B5ba43Acc380dCD6F9981a2cd985871c8b9Dd";
const USDT_ADDRESS = "0x5976EFa5Bec250546093b30f122ef1F2e6B69d53";
const ENTRY_FEE = "1";

// Quiz questions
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

const PROFILES = {
  EXPERT: { accuracy: 1.0, speed: "fast" },
  GOOD: { accuracy: 0.8, speed: "medium" },
  AVERAGE: { accuracy: 0.6, speed: "medium" },
  POOR: { accuracy: 0.4, speed: "slow" },
  RANDOM: { accuracy: 0.2, speed: "slow" },
};

async function loadOrCreateWallets() {
  if (fs.existsSync(WALLETS_FILE)) {
    console.log("📁 Loading existing wallets...");
    const data = JSON.parse(fs.readFileSync(WALLETS_FILE, "utf8"));
    const wallets = data.wallets.map(w => 
      new ethers.Wallet(w.privateKey).connect(ethers.provider)
    );
    console.log(`   ✅ Loaded ${wallets.length} wallets`);
    return { wallets, profiles: data.profiles };
  }
  
  console.log("🆕 Creating new wallets...");
  const profileDistribution = [
    ...Array(1).fill(PROFILES.EXPERT),
    ...Array(2).fill(PROFILES.GOOD),
    ...Array(4).fill(PROFILES.AVERAGE),
    ...Array(2).fill(PROFILES.POOR),
    ...Array(1).fill(PROFILES.RANDOM),
  ];
  
  const wallets = [];
  const profiles = [];
  
  for (let i = 0; i < NUM_PLAYERS; i++) {
    const wallet = ethers.Wallet.createRandom().connect(ethers.provider);
    wallets.push(wallet);
    profiles.push(profileDistribution[i] || PROFILES.AVERAGE);
  }
  
  // Save to file
  const data = {
    wallets: wallets.map((w, i) => ({
      privateKey: w.privateKey,
      address: w.address,
      profile: getProfileName(profiles[i])
    })),
    profiles: profiles.map(p => getProfileName(p))
  };
  
  fs.writeFileSync(WALLETS_FILE, JSON.stringify(data, null, 2));
  console.log(`   ✅ Created and saved ${wallets.length} wallets to ${WALLETS_FILE}`);
  
  return { wallets, profiles };
}

async function main() {
  console.log("\n🎮 ORCHESTRATED TESTNET SIMULATION (Reuses Wallets)");
  console.log("=".repeat(60));
  
  const [admin] = await ethers.getSigners();
  console.log(`\n👤 Admin: ${admin.address}`);
  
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
  
  // Load or create wallets
  const { wallets, profiles: profileNames } = await loadOrCreateWallets();
  
  const players = wallets.map((wallet, i) => ({
    wallet,
    address: wallet.address,
    profile: Object.values(PROFILES).find(p => getProfileName(p) === profileNames[i]),
    answers: [],
    commitHash: null,
    salt: null,
    score: 0,
  }));
  
  console.log(`\n📋 Players:`);
  players.forEach((p, i) => {
    console.log(`   ${i + 1}. ${p.address.slice(0, 10)}... (${getProfileName(p.profile)})`);
  });
  
  // Create Quiz
  console.log(`\n\n📚 Creating Quiz with 10 Questions`);
  console.log("-".repeat(60));
  
  const now = Math.floor(Date.now() / 1000);
  const quizStart = now + 300;                   // Start in 5 minutes (enough time for all to register)
  const commitDeadline = quizStart + 300;        // 5 minutes to commit
  const revealDeadline = commitDeadline + 180;   // 3 minutes to reveal
  const claimDeadline = revealDeadline + 3600;   // 1 hour to claim
  
  const questionCommits = QUESTIONS.map((q, i) => {
    const answer = q.correctAnswer.toString(); // Convert to string
    const salt = ethers.id(`question${i}salt`);
    // Contract uses: keccak256(abi.encodePacked(answers[i], salts[i]))
    return ethers.keccak256(
      ethers.solidityPacked(
        ["string", "bytes32"],
        [answer, salt]
      )
    );
  });
  
  const entryFee = ethers.parseUnits(ENTRY_FEE, 6);
  
  console.log(`   Entry Fee: ${ENTRY_FEE} USDT`);
  console.log(`   Questions: ${QUESTIONS.length}`);
  console.log(`   Start: ${new Date(quizStart * 1000).toLocaleTimeString()}`);
  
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
  
  // Register all players
  console.log(`\n\n🎫 Registering ${NUM_PLAYERS} Players`);
  console.log("-".repeat(60));
  
  for (let i = 0; i < players.length; i++) {
    const player = players[i];
    const playerUsdt = usdt.connect(player.wallet);
    const playerQuiz = quiz.connect(player.wallet);
    
    const balance = await usdt.balanceOf(player.address);
    if (balance < entryFee) {
      console.log(`   ⚠️  Wallet ${i + 1} needs USDT. Balance: ${ethers.formatUnits(balance, 6)}`);
      continue;
    }
    
    // Approve
    const approveTx = await playerUsdt.approve(PROXY_ADDRESS, entryFee);
    await approveTx.wait();
    
    // Register
    const registerTx = await playerQuiz.register(quizId);
    await registerTx.wait();
    
    console.log(`   ✅ ${i + 1}/${NUM_PLAYERS} - ${player.address.slice(0, 10)}... registered`);
  }
  
  console.log(`\n   ✅ All players registered!`);
  
  // Wait for quiz start
  console.log(`\n\n⏳ Waiting for Quiz to Start...`);
  console.log("-".repeat(60));
  console.log(`   Waiting until ${new Date(quizStart * 1000).toLocaleTimeString()}...`);
  
  await waitUntil(quizStart);
  console.log(`   ✅ Quiz started!`);
  
  // Commit answers
  console.log(`\n\n🎯 Players Committing Answers`);
  console.log("-".repeat(60));
  
  for (let i = 0; i < players.length; i++) {
    const player = players[i];
    const playerQuiz = quiz.connect(player.wallet);
    
    player.answers = generateAnswers(QUESTIONS, player.profile);
    player.salt = ethers.id(`player${i}salt${Date.now()}`);
    player.score = player.answers.filter((ans, idx) => ans === QUESTIONS[idx].correctAnswer).length;
    
    // Convert answers to strings (contract expects string[])
    const answersAsStrings = player.answers.map(a => a.toString());
    
    // Match contract's commit hash: keccak256(abi.encode(answers, salt))
    player.commitHash = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["string[]", "bytes32"],
        [answersAsStrings, player.salt]
      )
    );
    
    await simulateDelay(player.profile.speed);
    
    const commitTx = await playerQuiz.commitAnswer(quizId, player.commitHash);
    await commitTx.wait();
    
    console.log(`   ✅ ${i + 1}/${NUM_PLAYERS} - ${player.address.slice(0, 10)}... (${player.score}/10)`);
  }
  
  console.log(`\n   ✅ All answers committed!`);
  
  // Wait for commit deadline - ROBUST METHOD
  console.log(`\n\n⏳ Waiting for Commit Deadline...`);
  await waitUntil(commitDeadline);
  
  // Wait until blockchain timestamp exceeds commit deadline
  console.log(`   ⏳ Checking blockchain timestamp...`);
  let blockTimestamp = 0;
  let attempts = 0;
  while (blockTimestamp <= commitDeadline && attempts < 30) {
    const block = await ethers.provider.getBlock('latest');
    blockTimestamp = Number(block.timestamp);
    
    if (blockTimestamp <= commitDeadline) {
      const secondsToWait = (commitDeadline - blockTimestamp) + 5; // +5s buffer
      console.log(`   ⏳ Blockchain at ${blockTimestamp}, need ${commitDeadline}. Waiting ${secondsToWait}s...`);
      await new Promise(resolve => setTimeout(resolve, secondsToWait * 1000));
    }
    attempts++;
  }
  
  console.log(`   ✅ Commit phase ended! (blockchain: ${blockTimestamp}, deadline: ${commitDeadline})`);
  
  // Admin reveals solution first
  console.log(`\n\n🔓 Admin Revealing Solution`);
  console.log("-".repeat(60));
  
  const correctAnswersAsStrings = QUESTIONS.map(q => q.correctAnswer.toString());
  const salts = QUESTIONS.map((q, i) => ethers.id(`question${i}salt`));
  
  const revealSolutionTx = await quiz.revealSolution(quizId, correctAnswersAsStrings, salts);
  await revealSolutionTx.wait();
  console.log(`   ✅ Solution revealed by admin!`);
  
  // Now players can reveal answers
  console.log(`\n\n🔓 Players Revealing Answers`);
  console.log("-".repeat(60));
  
  for (let i = 0; i < players.length; i++) {
    const player = players[i];
    const playerQuiz = quiz.connect(player.wallet);
    
    // Convert answers to strings (contract expects string[])
    const answersAsStrings = player.answers.map(a => a.toString());
    
    const revealTx = await playerQuiz.revealAnswer(quizId, answersAsStrings, player.salt);
    await revealTx.wait();
    
    console.log(`   ✅ ${i + 1}/${NUM_PLAYERS} - ${player.address.slice(0, 10)}... revealed`);
  }
  
  console.log(`\n   ✅ All answers revealed!`);
  
  // Wait for reveal deadline - ROBUST METHOD
  console.log(`\n\n⏳ Waiting for Reveal Deadline...`);
  await waitUntil(revealDeadline);
  
  // Wait until blockchain timestamp exceeds reveal deadline
  console.log(`   ⏳ Checking blockchain timestamp...`);
  let revealBlockTimestamp = 0;
  let revealAttempts = 0;
  while (revealBlockTimestamp <= revealDeadline && revealAttempts < 30) {
    const block = await ethers.provider.getBlock('latest');
    revealBlockTimestamp = Number(block.timestamp);
    
    if (revealBlockTimestamp <= revealDeadline) {
      const secondsToWait = (revealDeadline - revealBlockTimestamp) + 5;
      console.log(`   ⏳ Blockchain at ${revealBlockTimestamp}, need ${revealDeadline}. Waiting ${secondsToWait}s...`);
      await new Promise(resolve => setTimeout(resolve, secondsToWait * 1000));
    }
    revealAttempts++;
  }
  
  console.log(`   ✅ Reveal phase ended! (blockchain: ${revealBlockTimestamp}, deadline: ${revealDeadline})`);
  
  // Finalize winners
  console.log(`\n\n🏆 Finalizing Winners`);
  console.log("-".repeat(60));
  
  const finalizeTx = await quiz.finalizeWinners(quizId);
  await finalizeTx.wait();
  
  const quizInfo = await quiz.quizzes(quizId);
  const winnerCount = Number(quizInfo.winnerCount);
  
  console.log(`   ✅ Quiz finalized! Winners: ${winnerCount}`);
  
  // Display results
  console.log(`\n\n📊 LEADERBOARD`);
  console.log("=".repeat(60));
  
  const results = [];
  for (const player of players) {
    const score = await quiz.correctAnswers(quizId, player.address);
    const winner = await quiz.isWinner(quizId, player.address);
    results.push({
      address: player.address,
      score: Number(score),
      profile: player.profile,
      winner: winner,
    });
  }
  
  results.sort((a, b) => b.score - a.score);
  
  results.forEach((r, i) => {
    const medal = r.winner ? "🏆" : "  ";
    console.log(`   ${medal} ${i + 1}. ${r.address.slice(0, 10)}... - ${r.score}/10 (${getProfileName(r.profile)})`);
  });
  
  // Winners claim
  console.log(`\n\n💰 Winners Claiming Rewards`);
  console.log("-".repeat(60));
  
  const winners = results.filter(r => r.winner);
  
  for (const winner of winners) {
    const winnerPlayer = players.find(p => p.address === winner.address);
    const playerQuiz = quiz.connect(winnerPlayer.wallet);
    
    const balanceBefore = await usdt.balanceOf(winner.address);
    const claimTx = await playerQuiz.claim(quizId, USDT_ADDRESS, winner.address);
    await claimTx.wait();
    const balanceAfter = await usdt.balanceOf(winner.address);
    const reward = balanceAfter - balanceBefore;
    
    console.log(`   ✅ ${winner.address.slice(0, 10)}... claimed ${ethers.formatUnits(reward, 6)} USDT`);
  }
  
  console.log(`\n\n🎊 TEST COMPLETE!`);
  console.log("=".repeat(60));
  console.log(`   Total Players: ${NUM_PLAYERS}`);
  console.log(`   Winners: ${winners.length}`);
  console.log(`   Wallets saved to: ${WALLETS_FILE}`);
  console.log(`\n✅ Rerun this script to use the same wallets! 🚀\n`);
}

// Helper functions
function generateAnswers(questions, profile) {
  return questions.map((q) => {
    const random = Math.random();
    if (random < profile.accuracy) {
      return q.correctAnswer;
    } else {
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

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
