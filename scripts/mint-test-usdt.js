/* eslint-disable no-console */
/**
 * Mint Test USDT
 * 
 * Mints test USDT tokens from the deployed Mock USDT contract
 */

const { ethers } = require("hardhat");
require("dotenv").config();

// Mock USDT deployed on Arbitrum Sepolia
const MOCK_USDT = "0x5976EFa5Bec250546093b30f122ef1F2e6B69d53";

async function main() {
  console.log("\n💰 Minting Test USDT");
  console.log("=" .repeat(60));

  const [signer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  
  console.log("Network:", network.name);
  console.log("Chain ID:", Number(network.chainId));
  console.log("Your Address:", signer.address);
  console.log("Mock USDT:", MOCK_USDT);
  console.log();

  // Connect to mock USDT
  const mockUSDT = await ethers.getContractAt("MockERC20", MOCK_USDT);

  // Check current balance
  const balanceBefore = await mockUSDT.balanceOf(signer.address);
  console.log("Current Balance:", ethers.formatUnits(balanceBefore, 6), "USDT");
  console.log();

  // Mint amount (default 100 USDT)
  const mintAmount = ethers.parseUnits("100", 6);
  
  console.log("💸 Minting 100 test USDT...");
  const tx = await mockUSDT.mint(signer.address, mintAmount);
  console.log("Transaction hash:", tx.hash);
  console.log("Waiting for confirmation...");
  
  await tx.wait();
  console.log("✅ Minted!");
  console.log();

  // Check new balance
  const balanceAfter = await mockUSDT.balanceOf(signer.address);
  console.log("New Balance:", ethers.formatUnits(balanceAfter, 6), "USDT");
  console.log("Minted:", ethers.formatUnits(balanceAfter - balanceBefore, 6), "USDT");
  console.log();

  console.log("=" .repeat(60));
  console.log("✅ SUCCESS!");
  console.log("=" .repeat(60));
  console.log();
  console.log("You now have test USDT to play with!");
  console.log();
  console.log("🔗 View on Arbiscan:");
  console.log("   https://sepolia.arbiscan.io/tx/" + tx.hash);
  console.log();
  console.log("💡 To mint more, run:");
  console.log("   npx hardhat run scripts/mint-test-usdt.js --network arbitrumSepolia");
  console.log();
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("\n❌ MINTING FAILED!");
    console.error(error);
    process.exit(1);
  });
