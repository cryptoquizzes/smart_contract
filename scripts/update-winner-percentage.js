/* eslint-disable no-console */
/**
 * Update Winner Percentage to 23%
 * 
 * Updates the deployed contract's maxWinnersBps from 2000 (20%) to 2300 (23%)
 */

const { ethers } = require("hardhat");
require("dotenv").config();

const CONTRACT_ADDRESS = "0x133B5ba43Acc380dCD6F9981a2cd985871c8b9Dd";
const NEW_PERCENTAGE = 2300; // 23% in basis points

async function main() {
  console.log("\n🔧 Updating Winner Percentage on Deployed Contract");
  console.log("=" .repeat(60));

  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  
  console.log("Network:", network.name);
  console.log("Chain ID:", Number(network.chainId));
  console.log("Contract:", CONTRACT_ADDRESS);
  console.log("Caller:", deployer.address);
  console.log();

  // Connect to deployed contract
  const quiz = await ethers.getContractAt("CryptoQuizzes", CONTRACT_ADDRESS);

  // Check current value
  console.log("📊 Current State:");
  const currentBps = await quiz.maxWinnersBps();
  const currentPercent = Number(currentBps) / 100;
  console.log("   Max Winners BPS:", currentBps.toString());
  console.log("   Max Winners %:", currentPercent + "%");
  console.log();

  // Check if already updated
  if (Number(currentBps) === NEW_PERCENTAGE) {
    console.log("✅ Already set to 23%! No update needed.");
    return;
  }

  // Update to new value
  console.log("🔄 Updating to:", NEW_PERCENTAGE, "bps (23%)");
  console.log("   Sending transaction...");
  
  const tx = await quiz.setMaxWinnersBps(NEW_PERCENTAGE);
  console.log("   Transaction hash:", tx.hash);
  console.log("   Waiting for confirmation...");
  
  await tx.wait();
  console.log("   ✅ Transaction confirmed!");
  console.log();

  // Verify new value
  console.log("📊 New State:");
  const newBps = await quiz.maxWinnersBps();
  const newPercent = Number(newBps) / 100;
  console.log("   Max Winners BPS:", newBps.toString());
  console.log("   Max Winners %:", newPercent + "%");
  console.log();

  console.log("=" .repeat(60));
  console.log("✅ UPDATE COMPLETE!");
  console.log("=" .repeat(60));
  console.log();
  console.log("Summary:");
  console.log("   Old: 20% (2000 bps)");
  console.log("   New: 23% (2300 bps)");
  console.log("   Change: +3% more winners eligible");
  console.log();
  console.log("🔗 View on Arbiscan:");
  console.log("   https://sepolia.arbiscan.io/tx/" + tx.hash);
  console.log();
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("\n❌ UPDATE FAILED!");
    console.error(error);
    process.exit(1);
  });
