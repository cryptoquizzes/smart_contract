const { ethers } = require("hardhat");
const fs = require("fs");
const path = require("path");

const PROXY_ADDRESS = "0x133B5ba43Acc380dCD6F9981a2cd985871c8b9Dd";
const USDT_ADDRESS = "0x5976EFa5Bec250546093b30f122ef1F2e6B69d53";
const QUIZ_ID = 15;

async function main() {
  console.log("\n🏁 Completing Quiz 15 - Leaderboard & Claims");
  console.log("=".repeat(60));
  
  const [admin] = await ethers.getSigners();
  const quiz = await ethers.getContractAt("CryptoQuizzes", PROXY_ADDRESS);
  const usdt = await ethers.getContractAt(
    ["function balanceOf(address) view returns(uint256)"],
    USDT_ADDRESS
  );
  
  // Load wallets
  const walletsFile = path.join(__dirname, 'test-wallets.json');
  const data = JSON.parse(fs.readFileSync(walletsFile, 'utf8'));
  
  // Display leaderboard
  console.log(`\n📊 LEADERBOARD - QUIZ 15`);
  console.log("=".repeat(60));
  
  const results = [];
  for (const w of data.wallets) {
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
  
  console.log(`\n\n🎊 QUIZ 15 COMPLETE!`);
  console.log("=".repeat(60));
  console.log(`   Total Players: 10`);
  console.log(`   Winners: ${winners.length}`);
  console.log(`\n✅ Another perfect execution! 🚀\n`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
