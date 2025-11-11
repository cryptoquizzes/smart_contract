const { ethers } = require("hardhat");

const PROXY_ADDRESS = "0x133B5ba43Acc380dCD6F9981a2cd985871c8b9Dd";
const QUIZ_ID = 9;

async function main() {
  const quiz = await ethers.getContractAt("CryptoQuizzes", PROXY_ADDRESS);
  
  const quizInfo = await quiz.quizzes(QUIZ_ID);
  const now = Math.floor(Date.now() / 1000);
  
  console.log("\n📋 Quiz 9 Status");
  console.log("=".repeat(60));
  console.log(`Start: ${new Date(Number(quizInfo.start) * 1000).toLocaleTimeString()}`);
  console.log(`Commit Deadline: ${new Date(Number(quizInfo.commitDeadline) * 1000).toLocaleTimeString()}`);
  console.log(`Reveal Deadline: ${new Date(Number(quizInfo.revealDeadline) * 1000).toLocaleTimeString()}`);
  console.log(`Claim Deadline: ${new Date(Number(quizInfo.claimDeadline) * 1000).toLocaleTimeString()}`);
  console.log(`\nCurrent Time: ${new Date(now * 1000).toLocaleTimeString()}`);
  console.log(`Solution Revealed: ${quizInfo.solutionRevealed}`);
  console.log(`Winners Finalized: ${quizInfo.winnersFinalized}`);
  console.log(`Winner Count: ${Number(quizInfo.winnerCount)}`);
  console.log(`Registrant Count: ${Number(quizInfo.registrantCount)}`);
  
  if (now < Number(quizInfo.revealDeadline)) {
    const secondsLeft = Number(quizInfo.revealDeadline) - now;
    console.log(`\n⏳ Reveal phase still active (${secondsLeft}s remaining)`);
    console.log(`   Cannot finalize until after reveal deadline!`);
  } else {
    console.log(`\n✅ Reveal phase ended - can finalize!`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
