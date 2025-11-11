const { ethers } = require("hardhat");

async function main() {
  const PROXY_ADDRESS = "0x133B5ba43Acc380dCD6F9981a2cd985871c8b9Dd";
  
  const [admin] = await ethers.getSigners();
  console.log("\n🔐 Granting Quiz Admin Role");
  console.log("Admin:", admin.address);
  
  const quiz = await ethers.getContractAt("CryptoQuizzes", PROXY_ADDRESS);
  
  // Check if already has role
  const hasRole = await quiz.isQuizAdmin(admin.address);
  
  console.log("Has QUIZ_ADMIN role:", hasRole);
  
  if (!hasRole) {
    console.log("\n⏳ Granting QUIZ_ADMIN role...");
    const tx = await quiz.grantQuizAdmin(admin.address);
    await tx.wait();
    console.log("✅ QUIZ_ADMIN role granted!");
  } else {
    console.log("✅ Already has QUIZ_ADMIN role!");
  }
  
  // Verify
  const verified = await quiz.isQuizAdmin(admin.address);
  console.log("Verified:", verified);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
