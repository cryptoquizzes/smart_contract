const { ethers } = require("hardhat");
const fs = require("fs");
const path = require("path");

const PROXY_ADDRESS = "0x133B5ba43Acc380dCD6F9981a2cd985871c8b9Dd";
const USDT_ADDRESS = "0x5976EFa5Bec250546093b30f122ef1F2e6B69d53";
const QUIZ_ID = 10;

async function waitUntil(timestamp) {
  while (Math.floor(Date.now() / 1000) < timestamp) {
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
}

async function main() {
  console.log("\n🏆 Finalizing Quiz 10 and Claiming Rewards");
  console.log("=".repeat(60));
  
  const [admin] = await ethers.getSigners();
  const quiz = await ethers.getContractAt("CryptoQuizzes", PROXY_ADDRESS);
  const usdt = await ethers.getContractAt(
    ["function balanceOf(address) view returns(uint256)"],
    USDT_ADDRESS
  );
  
  // Check quiz info
  const quizInfo = await quiz.quizzes(QUIZ_ID);
  const now = Math.floor(Date.now() / 1000);
  const revealDeadline = Number(quizInfo.revealDeadline);
  
  console.log(`\nReveal Deadline: ${new Date(revealDeadline * 1000).toLocaleTimeString()}`);
  console.log(`Current Time: ${new Date(now * 1000).toLocaleTimeString()}`);
  
  if (now < revealDeadline) {
    const secondsLeft = revealDeadline - now;
    console.log(`\n⏳ Waiting ${secondsLeft}s for reveal deadline...`);
    await waitUntil(revealDeadline);
    
    // Wait for blockchain timestamp to exceed reveal deadline
    console.log(`   ⏳ Checking blockchain timestamp...`);
    let blockTimestamp = 0;
    let attempts = 0;
    while (blockTimestamp <= revealDeadline && attempts < 30) {
      const block = await ethers.provider.getBlock('latest');
      blockTimestamp = Number(block.timestamp);
      
      if (blockTimestamp <= revealDeadline) {
        const secondsToWait = (revealDeadline - blockTimestamp) + 3;
        console.log(`   ⏳ Blockchain at ${blockTimestamp}, need ${revealDeadline}. Waiting ${secondsToWait}s...`);
        await new Promise(resolve => setTimeout(resolve, secondsToWait * 1000));
      }
      attempts++;
    }
    console.log(`✅ Reveal deadline passed! (blockchain: ${blockTimestamp})`);
  }
  
  // Check if already finalized
  const alreadyFinalized = quizInfo.winnersFinalized;
  
  if (!alreadyFinalized) {
    console.log("\n📊 Finalizing winners...");
    const finalizeTx = await quiz.finalizeWinners(QUIZ_ID);
    await finalizeTx.wait();
    console.log("✅ Winners finalized!");
  } else {
    console.log("\n✅ Winners already finalized!");
  }
  
  // Load test wallets
  const walletsFile = path.join(__dirname, 'test-wallets.json');
  const data = JSON.parse(fs.readFileSync(walletsFile, 'utf8'));
  
  // Display leaderboard
  console.log("\n\n📊 LEADERBOARD - QUIZ 10");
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
  console.log("\n\n💰 Winners Claiming Rewards");
  console.log("=".repeat(60));
  
  const winners = results.filter(r => r.winner);
  
  for (const winner of winners) {
    const winnerData = data.wallets.find(w => w.address === winner.address);
    const wallet = new ethers.Wallet(winnerData.privateKey, ethers.provider);
    const playerQuiz = quiz.connect(wallet);
    
    const balanceBefore = await usdt.balanceOf(winner.address);
    
    try {
      // claim(quizId, payoutToken, to)
      const claimTx = await playerQuiz.claim(QUIZ_ID, USDT_ADDRESS, winner.address);
      await claimTx.wait();
      
      const balanceAfter = await usdt.balanceOf(winner.address);
      const reward = balanceAfter - balanceBefore;
      
      console.log(`   ✅ ${winner.address.slice(0, 10)}... claimed ${ethers.formatUnits(reward, 6)} USDT`);
    } catch (error) {
      console.log(`   ❌ ${winner.address.slice(0, 10)}... claim failed: ${error.message}`);
    }
  }
  
  console.log("\n\n🎊 QUIZ 10 COMPLETE!");
  console.log("=".repeat(60));
  console.log(`   Total Players: 10`);
  console.log(`   Winners: ${winners.length}`);
  console.log(`\n✅ Test run successful! 🚀\n`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
