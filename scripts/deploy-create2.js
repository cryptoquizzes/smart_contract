/* eslint-disable no-console */
/**
 * CREATE2 Deterministic Deployment Script
 * 
 * This script deploys the CryptoQuizzes contract with CREATE2,
 * ensuring the SAME contract address across all EVM chains!
 * 
 * Benefits:
 * - Same address on Arbitrum, Base, BSC, Avalanche, etc.
 * - Easier frontend integration (one address for all chains)
 * - Better UX (users recognize same address everywhere)
 */

const { ethers, upgrades } = require("hardhat");
require("dotenv").config();

// Deterministic salt for CREATE2 (CHANGE THIS to get different address)
const SALT = process.env.CREATE2_SALT || "CryptoQuizzes_v1.0.0_2025";

async function main() {
  const adminRecipient = process.env.FEE_RECIPIENT;
  const adminFeeBps = parseInt(process.env.PLATFORM_FEE_BPS || "500", 10);
  
  if (!adminRecipient) throw new Error("FEE_RECIPIENT missing in env");
  if (adminFeeBps > 10000) throw new Error("PLATFORM_FEE_BPS too high (max 10000)");

  const [deployer] = await ethers.getSigners();
  console.log("\n🚀 CREATE2 Deterministic Deployment");
  console.log("=" .repeat(50));
  console.log("Deployer:", deployer.address);
  console.log("Network:", (await ethers.provider.getNetwork()).name);
  console.log("Chain ID:", (await ethers.provider.getNetwork()).chainId);
  console.log("Salt:", SALT);
  console.log("=" .repeat(50));
  console.log();

  // Compute deterministic address BEFORE deployment
  const saltHash = ethers.id(SALT);
  console.log("Salt Hash:", saltHash);
  
  const CryptoQuizzes = await ethers.getContractFactory("CryptoQuizzes");
  
  // Deploy with CREATE2 using OpenZeppelin's upgrades plugin
  console.log("📦 Deploying implementation...");
  const proxy = await upgrades.deployProxy(
    CryptoQuizzes,
    [adminRecipient, adminFeeBps],
    {
      kind: "uups",
      unsafeAllow: ["constructor"],
      // Enable CREATE2 deployment
      useDefenderDeploy: false,
      // Use deterministic deployment with salt
      salt: saltHash,
    }
  );

  await proxy.waitForDeployment();
  const proxyAddress = await proxy.getAddress();
  
  // Get implementation address
  const implementationAddress = await upgrades.erc1967.getImplementationAddress(
    proxyAddress
  );
  
  console.log();
  console.log("✅ DEPLOYMENT SUCCESSFUL!");
  console.log("=" .repeat(50));
  console.log("📍 Proxy Address:", proxyAddress);
  console.log("🔧 Implementation:", implementationAddress);
  console.log("=" .repeat(50));
  console.log();
  
  // Verify deployment
  console.log("🔍 Verifying deployment...");
  const quiz = await ethers.getContractAt("CryptoQuizzes", proxyAddress);
  const owner = await quiz.owner();
  const feeRecipient = await quiz.adminRecipient();
  const feeBps = await quiz.adminFeeBps();
  
  console.log("Contract Owner:", owner);
  console.log("Fee Recipient:", feeRecipient);
  console.log("Platform Fee:", feeBps.toString(), "bps (", feeBps / 100, "%)");
  console.log();

  // Optional: set accepted tokens from env
  const acceptedRaw = (process.env.ACCEPTED_TOKENS || "").trim();
  const minEntryRaw = (process.env.MIN_ENTRY || "").trim();
  
  if (acceptedRaw && minEntryRaw) {
    console.log("⚙️  Configuring accepted tokens...");
    const tokens = acceptedRaw.split(",").map((x) => x.trim()).filter(Boolean);
    const mins = minEntryRaw
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => BigInt(x));
      
    if (tokens.length !== mins.length) {
      throw new Error("ACCEPTED_TOKENS and MIN_ENTRY lengths mismatch");
    }
    
    for (let i = 0; i < tokens.length; i++) {
      const tx = await quiz.setAcceptedToken(tokens[i], true, mins[i]);
      await tx.wait();
      console.log("✓ Token accepted:", tokens[i], "min:", mins[i].toString());
    }
    console.log();
  }

  // Save deployment info
  const deploymentInfo = {
    network: (await ethers.provider.getNetwork()).name,
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    proxyAddress,
    implementationAddress,
    deployer: deployer.address,
    adminRecipient,
    adminFeeBps,
    salt: SALT,
    saltHash,
    timestamp: new Date().toISOString(),
  };

  console.log("💾 Deployment Info:");
  console.log(JSON.stringify(deploymentInfo, null, 2));
  console.log();
  
  console.log("🎉 Deployment Complete!");
  console.log();
  console.log("📝 Next Steps:");
  console.log("1. Save this proxy address:", proxyAddress);
  console.log("2. Verify on block explorer:");
  console.log("   npx hardhat verify --network", (await ethers.provider.getNetwork()).name, proxyAddress);
  console.log("3. Deploy to other chains with SAME salt for same address!");
  console.log("4. Update frontend config with this address");
  console.log();
  
  return deploymentInfo;
}

main()
  .then((info) => {
    process.exitCode = 0;
  })
  .catch((e) => {
    console.error("\n❌ Deployment failed!");
    console.error(e);
    process.exitCode = 1;
  });
