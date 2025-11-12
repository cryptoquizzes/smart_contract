/**
 * Upgrade CryptoQuizzes Contract
 * Deploys new implementation and upgrades the proxy
 */

const { ethers, upgrades } = require("hardhat");

// Proxy address on Arbitrum Sepolia
const PROXY_ADDRESS = "0x133B5ba43Acc380dCD6F9981a2cd985871c8b9Dd";

async function main() {
  console.log("\n🔄 UPGRADING CRYPTOQUIZZES CONTRACT");
  console.log("=".repeat(60));
  
  const [deployer] = await ethers.getSigners();
  console.log(`\n👤 Deployer: ${deployer.address}`);
  console.log(`📋 Proxy: ${PROXY_ADDRESS}`);
  
  // Get the new implementation factory
  const CryptoQuizzesV2 = await ethers.getContractFactory("CryptoQuizzes");
  
  console.log(`\n⏳ Deploying new implementation...`);
  
  // Upgrade the proxy to the new implementation
  // Using unsafeAllow options because we have a proper constructor() { _disableInitializers(); }
  const upgraded = await upgrades.upgradeProxy(PROXY_ADDRESS, CryptoQuizzesV2, {
    unsafeAllow: ['constructor'],
    kind: 'uups'
  });
  await upgraded.waitForDeployment();
  
  const newImplAddress = await upgrades.erc1967.getImplementationAddress(PROXY_ADDRESS);
  
  console.log(`\n✅ UPGRADE SUCCESSFUL!`);
  console.log("=".repeat(60));
  console.log(`\n📊 Deployment Info:`);
  console.log(`   Proxy: ${PROXY_ADDRESS} (unchanged)`);
  console.log(`   New Implementation: ${newImplAddress}`);
  
  // Verify the upgrade worked by checking a constant
  const contract = await ethers.getContractAt("CryptoQuizzes", PROXY_ADDRESS);
  const minParticipants = await contract.MIN_PARTICIPANTS();
  const maxParticipants = await contract.MAX_PARTICIPANTS();
  
  console.log(`\n🔧 New Features Verified:`);
  console.log(`   MIN_PARTICIPANTS: ${minParticipants}`);
  console.log(`   MAX_PARTICIPANTS: ${maxParticipants}`);
  
  // Check current fee configuration
  const adminFeeBps = await contract.adminFeeBps();
  const maxWinnersBps = await contract.maxWinnersBps();
  const referralBps = await contract.referralBps();
  
  console.log(`\n💰 Current Fee Configuration (preserved):`);
  console.log(`   Platform Fee: ${adminFeeBps} BPS (${Number(adminFeeBps) / 100}%)`);
  console.log(`   Max Winners: ${maxWinnersBps} BPS (Top ${Number(maxWinnersBps) / 100}%)`);
  console.log(`   Referral: ${referralBps} BPS (${Number(referralBps) / 100}%)`);
  
  console.log(`\n📝 Changes in this upgrade:`);
  console.log(`   ✅ Added MIN_PARTICIPANTS = 5 requirement`);
  console.log(`   ✅ Enhanced commit validation (min 5 players)`);
  console.log(`   ✅ Improved refund logic for underfilled quizzes`);
  
  console.log(`\n🔗 View on Arbiscan:`);
  console.log(`   Proxy: https://sepolia.arbiscan.io/address/${PROXY_ADDRESS}`);
  console.log(`   Implementation: https://sepolia.arbiscan.io/address/${newImplAddress}`);
  
  console.log(`\n✅ Contract upgraded successfully! 🎉\n`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
