const { ethers } = require("hardhat");

async function main() {
  const PROXY_ADDRESS = "0x133B5ba43Acc380dCD6F9981a2cd985871c8b9Dd";
  const USDT_ADDRESS = "0x5976EFa5Bec250546093b30f122ef1F2e6B69d53";
  
  const [admin] = await ethers.getSigners();
  console.log("\n⚙️  Configuring Test USDT Token");
  console.log("Admin:", admin.address);
  console.log("Token:", USDT_ADDRESS);
  
  const quiz = await ethers.getContractAt("CryptoQuizzes", PROXY_ADDRESS);
  
  // Check if token is already accepted
  const isAccepted = await quiz.acceptedTokens(USDT_ADDRESS);
  console.log("\nToken accepted:", isAccepted);
  
  if (!isAccepted) {
    console.log("\n⏳ Setting token as accepted...");
    const minEntry = ethers.parseUnits("1", 6); // 1 USDT with 6 decimals
    const tx = await quiz.setAcceptedToken(USDT_ADDRESS, true, minEntry);
    await tx.wait();
    console.log("✅ Token configured!");
  } else {
    console.log("✅ Token already configured!");
  }
  
  // Verify
  const verified = await quiz.acceptedTokens(USDT_ADDRESS);
  const minEntry = await quiz.minEntryByToken(USDT_ADDRESS);
  console.log("\nVerified accepted:", verified);
  console.log("Min entry:", ethers.formatUnits(minEntry, 6), "USDT");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
