/* eslint-disable no-console */
/**
 * Deploy Mock USDT Token for Frontend Testing
 * 
 * Deploys a simple ERC20 token that users can mint freely
 * for testing the frontend payment flow
 */

const { ethers } = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  console.log("\n💰 Deploying Mock USDT Token for Testing");
  console.log("=" .repeat(60));

  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  
  console.log("Deployer:", deployer.address);
  console.log("Network:", network.name);
  console.log("Chain ID:", Number(network.chainId));
  console.log();

  // Deploy Mock ERC20
  console.log("📦 Deploying MockERC20...");
  const MockERC20 = await ethers.getContractFactory("MockERC20");
  const mockUSDT = await MockERC20.deploy(
    "Test USDT",  // name
    "tUSDT",      // symbol
    6             // decimals (same as real USDT)
  );
  
  await mockUSDT.waitForDeployment();
  const tokenAddress = await mockUSDT.getAddress();
  
  console.log("✅ Mock USDT deployed at:", tokenAddress);
  console.log();

  // Mint some tokens to deployer for testing
  console.log("💸 Minting test tokens...");
  const mintAmount = ethers.parseUnits("10000", 6); // 10,000 test USDT
  await mockUSDT.mint(deployer.address, mintAmount);
  
  const balance = await mockUSDT.balanceOf(deployer.address);
  console.log("✅ Minted:", ethers.formatUnits(balance, 6), "tUSDT to deployer");
  console.log();

  // Configure on CryptoQuizzes contract
  const QUIZ_CONTRACT = "0x133B5ba43Acc380dCD6F9981a2cd985871c8b9Dd";
  console.log("⚙️  Configuring token on CryptoQuizzes...");
  
  const quiz = await ethers.getContractAt("CryptoQuizzes", QUIZ_CONTRACT);
  const minEntry = ethers.parseUnits("1", 6); // 1 USDT minimum
  
  const tx = await quiz.setAcceptedToken(tokenAddress, true, minEntry);
  await tx.wait();
  
  console.log("✅ Token configured as accepted");
  console.log("   Min Entry: 1 USDT");
  console.log();

  // Save deployment info
  const deploymentInfo = {
    network: network.name,
    chainId: Number(network.chainId),
    mockUSDT: {
      address: tokenAddress,
      name: "Test USDT",
      symbol: "tUSDT",
      decimals: 6,
    },
    deployer: deployer.address,
    timestamp: new Date().toISOString(),
  };

  const deploymentsFile = path.join(__dirname, "../deployments.json");
  let deployments = {};
  
  if (fs.existsSync(deploymentsFile)) {
    deployments = JSON.parse(fs.readFileSync(deploymentsFile, "utf8"));
  }
  
  deployments[deploymentInfo.chainId] = {
    ...deployments[deploymentInfo.chainId],
    ...deploymentInfo,
  };
  
  fs.writeFileSync(deploymentsFile, JSON.stringify(deployments, null, 2));
  console.log("💾 Deployment info saved to deployments.json");
  console.log();

  // Instructions
  console.log("=" .repeat(60));
  console.log("✅ SETUP COMPLETE!");
  console.log("=" .repeat(60));
  console.log();
  console.log("📝 Next steps:");
  console.log();
  console.log("1. Update frontend configuration:");
  console.log("   File: packages/web/src/lib/gameActions.ts");
  console.log("   Change Mock USDT address to:", tokenAddress);
  console.log();
  console.log("2. Get test tokens:");
  console.log("   - Go to:", tokenAddress);
  console.log("   - Call: mint(yourAddress, 100000000)  // 100 USDT");
  console.log("   - Or use this script to mint");
  console.log();
  console.log("3. Test the payment flow:");
  console.log("   - Open frontend: http://localhost:3000");
  console.log("   - Connect wallet");
  console.log("   - Try to pay $1");
  console.log();
  console.log("🔗 View on Arbiscan:");
  console.log("   https://sepolia.arbiscan.io/address/" + tokenAddress);
  console.log();
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("\n❌ DEPLOYMENT FAILED!");
    console.error(error);
    process.exit(1);
  });
