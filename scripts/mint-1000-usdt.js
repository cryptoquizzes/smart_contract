/**
 * Mint 1000 USDT for Distribution
 * Mints 1000 test USDT tokens to the deployer address on Arbitrum Sepolia
 */

const { ethers } = require("hardhat");

// Contract addresses
const USDT_ADDRESS = "0x5976EFa5Bec250546093b30f122ef1F2e6B69d53";
const AMOUNT_TO_MINT = "1000"; // 1000 USDT

async function main() {
  console.log("\n💰 MINTING 1000 TEST USDT");
  console.log("=".repeat(60));
  
  const [deployer] = await ethers.getSigners();
  console.log(`\n👤 Deployer: ${deployer.address}`);
  console.log(`💰 Token: ${USDT_ADDRESS}`);
  
  // Get USDT contract instance (Mock USDT has 6 decimals)
  const usdt = await ethers.getContractAt(
    [
      "function mint(address to, uint256 amount) external",
      "function balanceOf(address account) view returns(uint256)",
      "function decimals() view returns(uint8)",
      "function totalSupply() view returns(uint256)"
    ],
    USDT_ADDRESS
  );
  
  // Check current balance
  const balanceBefore = await usdt.balanceOf(deployer.address);
  const decimals = await usdt.decimals();
  const totalSupply = await usdt.totalSupply();
  
  console.log(`\n📊 Current State:`);
  console.log(`   Decimals: ${decimals}`);
  console.log(`   Your Balance: ${ethers.formatUnits(balanceBefore, decimals)} USDT`);
  console.log(`   Total Supply: ${ethers.formatUnits(totalSupply, decimals)} USDT`);
  
  // Mint 1000 USDT
  console.log(`\n⏳ Minting ${AMOUNT_TO_MINT} USDT...`);
  const amountInWei = ethers.parseUnits(AMOUNT_TO_MINT, decimals);
  
  const mintTx = await usdt.mint(deployer.address, amountInWei);
  console.log(`   Transaction submitted: ${mintTx.hash}`);
  
  await mintTx.wait();
  console.log(`   ✅ Transaction confirmed!`);
  
  // Check new balance
  const balanceAfter = await usdt.balanceOf(deployer.address);
  const newTotalSupply = await usdt.totalSupply();
  const minted = balanceAfter - balanceBefore;
  
  console.log(`\n✅ MINT SUCCESSFUL!`);
  console.log("=".repeat(60));
  console.log(`\n📊 New State:`);
  console.log(`   Minted: ${ethers.formatUnits(minted, decimals)} USDT`);
  console.log(`   New Balance: ${ethers.formatUnits(balanceAfter, decimals)} USDT`);
  console.log(`   New Total Supply: ${ethers.formatUnits(newTotalSupply, decimals)} USDT`);
  
  console.log(`\n💸 You can now distribute USDT to test wallets!`);
  console.log(`\n🔗 View on Arbiscan:`);
  console.log(`   https://sepolia.arbiscan.io/tx/${mintTx.hash}`);
  console.log(`   https://sepolia.arbiscan.io/address/${USDT_ADDRESS}\n`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
