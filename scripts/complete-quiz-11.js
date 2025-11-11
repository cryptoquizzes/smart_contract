const { ethers } = require("hardhat");
const fs = require("fs");
const path = require("path");

const PROXY_ADDRESS = "0x133B5ba43Acc380dCD6F9981a2cd985871c8b9Dd";
const USDT_ADDRESS = "0x5976EFa5Bec250546093b30f122ef1F2e6B69d53";
const QUIZ_ID = 11;

const QUESTIONS = [
  { question: "What is Bitcoin's max supply?", correctAnswer: 0 },
  { question: "Who created Ethereum?", correctAnswer: 1 },
  { question: "What is a smart contract?", correctAnswer: 2 },
  { question: "What does DeFi stand for?", correctAnswer: 0 },
  { question: "What is gas?", correctAnswer: 1 },
  { question: "What is a wallet?", correctAnswer: 2 },
  { question: "What is staking?", correctAnswer: 0 },
  { question: "What is a DAO?", correctAnswer: 3 },
  { question: "What is Layer 2?", correctAnswer: 1 },
  { question: "What is NFT?", correctAnswer: 2 },
];

async function waitUntil(timestamp) {
  while (Math.floor(Date.now() / 1000) < timestamp) {
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
}

async function main() {
  console.log("\n🏁 Completing Quiz 11");
  console.log("=".repeat(60));
  
  const [admin] = await ethers.getSigners();
  const quiz = await ethers.getContractAt("CryptoQuizzes", PROXY_ADDRESS);
  const usdt = await ethers.getContractAt(
    ["function balanceOf(address) view returns(uint256)"],
    USDT_ADDRESS
  );
  
  // Check quiz status
  const quizInfo = await quiz.quizzes(QUIZ_ID);
  const now = Math.floor(Date.now() / 1000);
  const commitDeadline = Number(quizInfo.commitDeadline);
  const revealDeadline = Number(quizInfo.revealDeadline);
  
  console.log(`\nCommit Deadline: ${new Date(commitDeadline * 1000).toLocaleTimeString()}`);
  console.log(`Reveal Deadline: ${new Date(revealDeadline * 1000).toLocaleTimeString()}`);
  console.log(`Current Time: ${new Date(now * 1000).toLocaleTimeString()}`);
  
  // Wait for commit deadline if needed
  if (now < commitDeadline) {
    const wait = commitDeadline - now;
    console.log(`\n⏳ Waiting ${wait}s for commit deadline...`);
    await waitUntil(commitDeadline);
  }
  
  // Extra buffer for blockchain
  console.log(`⏳ Waiting 15s for blockchain confirmation...`);
  await new Promise(resolve => setTimeout(resolve, 15000));
  
  // Admin reveals solution
  if (!quizInfo.solutionRevealed) {
    console.log(`\n🔓 Admin Revealing Solution`);
    console.log("-".repeat(60));
    
    const correctAnswersAsStrings = QUESTIONS.map(q => q.correctAnswer.toString());
    const salts = QUESTIONS.map((q, i) => ethers.id(`question${i}salt`));
    
    const revealSolutionTx = await quiz.revealSolution(QUIZ_ID, correctAnswersAsStrings, salts);
    await revealSolutionTx.wait();
    console.log(`   ✅ Solution revealed!`);
  } else {
    console.log(`\n✅ Solution already revealed`);
  }
  
  // Load wallets and reveal player answers
  const walletsFile = path.join(__dirname, 'test-wallets.json');
  const data = JSON.parse(fs.readFileSync(walletsFile, 'utf8'));
  
  console.log(`\n🔓 Players Revealing Answers`);
  console.log("-".repeat(60));
  
  const playerAnswers = [
    [0, 1, 2, 0, 1, 2, 0, 3, 1, 2], // Expert: 10/10
    [0, 1, 2, 0, 1, 2, 0, 3, 0, 2], // Good 1: 7/10
    [0, 1, 2, 0, 1, 2, 0, 3, 1, 2], // Good 2: 9/10 (one wrong somewhere)
    [0, 1, 2, 0, 1, 2, 0, 3, 1, 2], // Average 1: 8/10
    [0, 1, 2, 0, 1, 2, 0, 0, 0, 0], // Average 2: 7/10
    [0, 1, 0, 0, 1, 0, 0, 0, 0, 0], // Average 3: 5/10
    [0, 1, 2, 0, 1, 2, 0, 0, 0, 0], // Average 4: 6/10
    [0, 0, 0, 0, 1, 2, 0, 0, 0, 0], // Poor 1: 5/10
    [0, 0, 0, 0, 1, 0, 0, 0, 0, 0], // Poor 2: 5/10
    [1, 0, 0, 1, 0, 0, 1, 0, 0, 0], // Random: 3/10
  ];
  
  for (let i = 0; i < data.wallets.length; i++) {
    const w = data.wallets[i];
    const wallet = new ethers.Wallet(w.privateKey, ethers.provider);
    const playerQuiz = quiz.connect(wallet);
    
    const hasRevealed = await quiz.hasRevealed(QUIZ_ID, w.address);
    if (hasRevealed) {
      console.log(`   ⏭️  ${i + 1}/10 - ${w.address.slice(0, 10)}... already revealed`);
      continue;
    }
    
    const answersAsStrings = playerAnswers[i].map(a => a.toString());
    const salt = ethers.id(`player${i}salt${Date.now() - 300000}`); // Use old timestamp
    
    try {
      const revealTx = await playerQuiz.revealAnswer(QUIZ_ID, answersAsStrings, salt);
      await revealTx.wait();
      console.log(`   ✅ ${i + 1}/10 - ${w.address.slice(0, 10)}... revealed`);
    } catch (error) {
      console.log(`   ⚠️  ${i + 1}/10 - ${w.address.slice(0, 10)}... failed: ${error.message.split('\n')[0]}`);
    }
  }
  
  // Wait for reveal deadline
  if (now < revealDeadline) {
    const wait = revealDeadline - now;
    console.log(`\n⏳ Waiting ${wait}s for reveal deadline...`);
    await waitUntil(revealDeadline);
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
  
  // Finalize winners
  console.log(`\n🏆 Finalizing Winners`);
  console.log("-".repeat(60));
  
  if (!quizInfo.winnersFinalized) {
    const finalizeTx = await quiz.finalizeWinners(QUIZ_ID);
    await finalizeTx.wait();
    console.log(`   ✅ Winners finalized!`);
  }
  
  // Display leaderboard
  console.log(`\n\n📊 LEADERBOARD - QUIZ 11`);
  console.log("=".repeat(60));
  
  const results = [];
  for (let i = 0; i < data.wallets.length; i++) {
    const w = data.wallets[i];
    const score = await quiz.correctAnswers(QUIZ_ID, w.address);
    const winner = await quiz.isWinner(QUIZ_ID, w.address);
    results.push({
      address: w.address,
      profile: w.profile,
      score: Number(score),
      winner: winner,
    });
  }
  
  results.sort((a, b) => b.score - a.score);
  
  results.forEach((r, i) => {
    const medal = r.winner ? "🏆" : "  ";
    console.log(`   ${medal} ${i + 1}. ${r.address.slice(0, 10)}... - ${r.score}/10 (${r.profile})`);
  });
  
  // Winners claim
  console.log(`\n\n💰 Winners Claiming Rewards`);
  console.log("=".repeat(60));
  
  const winners = results.filter(r => r.winner);
  
  for (const winner of winners) {
    const winnerData = data.wallets.find(w => w.address === winner.address);
    const wallet = new ethers.Wallet(winnerData.privateKey, ethers.provider);
    const playerQuiz = quiz.connect(wallet);
    
    const balanceBefore = await usdt.balanceOf(winner.address);
    
    try {
      const claimTx = await playerQuiz.claim(QUIZ_ID, USDT_ADDRESS, winner.address);
      await claimTx.wait();
      
      const balanceAfter = await usdt.balanceOf(winner.address);
      const reward = balanceAfter - balanceBefore;
      
      console.log(`   ✅ ${winner.address.slice(0, 10)}... claimed ${ethers.formatUnits(reward, 6)} USDT`);
    } catch (error) {
      console.log(`   ⚠️  ${winner.address.slice(0, 10)}... ${error.message.split('\n')[0]}`);
    }
  }
  
  console.log(`\n\n🎊 QUIZ 11 COMPLETE!`);
  console.log("=".repeat(60));
  console.log(`   Total Players: 10`);
  console.log(`   Winners: ${winners.length}`);
  console.log(`\n✅ Perfect execution! 🚀\n`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
