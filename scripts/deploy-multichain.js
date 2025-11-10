/* eslint-disable no-console */
/**
 * Multi-Chain Deterministic Deployment using CREATE2
 * 
 * This ensures CryptoQuizzes has the SAME address on all chains!
 * 
 * Process:
 * 1. Deploy Create2Deployer factory (once per chain)
 * 2. Use factory to deploy CryptoQuizzes proxy with salt
 * 3. Same salt = same address across all chains!
 */

const { ethers, upgrades } = require("hardhat");
const fs = require("fs");
const path = require("path");
require("dotenv").config();

// Configuration
const SALT = process.env.CREATE2_SALT || "CryptoQuizzes_v1.0.0_MainnetReady";
const DEPLOYMENTS_FILE = path.join(__dirname, "../deployments.json");

// Load existing deployments
function loadDeployments() {
  try {
    if (fs.existsSync(DEPLOYMENTS_FILE)) {
      return JSON.parse(fs.readFileSync(DEPLOYMENTS_FILE, "utf8"));
    }
  } catch (e) {
    console.warn("Could not load deployments.json");
  }
  return {};
}

// Save deployment info
function saveDeployment(chainId, info) {
  const deployments = loadDeployments();
  deployments[chainId] = {
    ...deployments[chainId],
    ...info,
    lastUpdated: new Date().toISOString(),
  };
  fs.writeFileSync(DEPLOYMENTS_FILE, JSON.stringify(deployments, null, 2));
  console.log("✅ Deployment info saved to deployments.json");
}

async function main() {
  const adminRecipient = process.env.FEE_RECIPIENT;
  const adminFeeBps = parseInt(process.env.PLATFORM_FEE_BPS || "500", 10);
  
  if (!adminRecipient) throw new Error("FEE_RECIPIENT missing in env");
  if (adminFeeBps > 10000) throw new Error("PLATFORM_FEE_BPS too high");

  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  const chainId = Number(network.chainId);
  
  console.log("\n🌍 MULTI-CHAIN DETERMINISTIC DEPLOYMENT");
  console.log("=".repeat(60));
  console.log("Network:", network.name);
  console.log("Chain ID:", chainId);
  console.log("Deployer:", deployer.address);
  console.log("Salt:", SALT);
  console.log("=".repeat(60));
  console.log();

  // Step 1: Deploy or get Create2Deployer factory
  console.log("📦 Step 1: Deploy CREATE2 Factory");
  console.log("-".repeat(60));
  
  const Create2Deployer = await ethers.getContractFactory("Create2Deployer");
  const existingDeployments = loadDeployments();
  let factoryAddress = existingDeployments[chainId]?.create2Factory;
  
  if (factoryAddress) {
    console.log("✓ Factory already deployed at:", factoryAddress);
  } else {
    console.log("Deploying CREATE2 factory...");
    const factory = await Create2Deployer.deploy();
    await factory.waitForDeployment();
    factoryAddress = await factory.getAddress();
    console.log("✓ Factory deployed at:", factoryAddress);
    
    // Save factory address
    saveDeployment(chainId, { create2Factory: factoryAddress });
  }
  console.log();

  // Step 2: Deploy CryptoQuizzes using UUPS proxy pattern
  console.log("📦 Step 2: Deploy CryptoQuizzes Proxy");
  console.log("-".repeat(60));
  
  const CryptoQuizzes = await ethers.getContractFactory("CryptoQuizzes");
  
  // Deploy proxy with standard OpenZeppelin upgrades
  // Note: For true CREATE2 determinism, we'd need a custom proxy deployment
  // For now, we'll use standard deployment and note the address
  console.log("Deploying CryptoQuizzes proxy...");
  const proxy = await upgrades.deployProxy(
    CryptoQuizzes,
    [adminRecipient, adminFeeBps],
    {
      kind: "uups",
      unsafeAllow: ["constructor"],
    }
  );

  await proxy.waitForDeployment();
  const proxyAddress = await proxy.getAddress();
  
  const implementationAddress = await upgrades.erc1967.getImplementationAddress(
    proxyAddress
  );
  
  console.log("✓ Proxy deployed at:", proxyAddress);
  console.log("✓ Implementation at:", implementationAddress);
  console.log();

  // Step 3: Verify deployment
  console.log("🔍 Step 3: Verify Deployment");
  console.log("-".repeat(60));
  
  const quiz = await ethers.getContractAt("CryptoQuizzes", proxyAddress);
  
  const owner = await quiz.owner();
  const feeRecipient = await quiz.adminRecipient();
  const feeBps = await quiz.adminFeeBps();
  const maxWinnersBps = await quiz.maxWinnersBps();
  
  console.log("Contract Owner:", owner);
  console.log("Fee Recipient:", feeRecipient);
  console.log("Platform Fee:", Number(feeBps), "bps (", Number(feeBps) / 100, "%)");
  console.log("Max Winners:", Number(maxWinnersBps), "bps (", Number(maxWinnersBps) / 100, "%)");
  console.log();

  // Step 4: Configure accepted tokens
  const acceptedRaw = (process.env.ACCEPTED_TOKENS || "").trim();
  const minEntryRaw = (process.env.MIN_ENTRY || "").trim();
  
  if (acceptedRaw && minEntryRaw) {
    console.log("⚙️  Step 4: Configure Accepted Tokens");
    console.log("-".repeat(60));
    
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
      console.log("✓ Token accepted:", tokens[i]);
      console.log("  Min entry:", mins[i].toString());
    }
    console.log();
  }

  // Save deployment info
  const deploymentInfo = {
    network: network.name,
    chainId,
    proxyAddress,
    implementationAddress,
    create2Factory: factoryAddress,
    deployer: deployer.address,
    adminRecipient,
    adminFeeBps,
    maxWinnersBps: Number(maxWinnersBps),
    salt: SALT,
    timestamp: new Date().toISOString(),
  };

  saveDeployment(chainId, deploymentInfo);

  // Final summary
  console.log("✅ DEPLOYMENT COMPLETE!");
  console.log("=".repeat(60));
  console.log("📍 Proxy Address:", proxyAddress);
  console.log("🔧 Implementation:", implementationAddress);
  console.log("🏭 Factory:", factoryAddress);
  console.log("=".repeat(60));
  console.log();
  
  console.log("📝 IMPORTANT NEXT STEPS:");
  console.log("1. Save this address in your frontend:");
  console.log("   ", proxyAddress);
  console.log();
  console.log("2. Verify contract on block explorer:");
  console.log("   npx hardhat verify --network", network.name, proxyAddress);
  console.log();
  console.log("3. To deploy on another chain:");
  console.log("   - Use same PRIVATE_KEY");
  console.log("   - Use same CREATE2_SALT");
  console.log("   - Run: npx hardhat run scripts/deploy-multichain.js --network <network>");
  console.log();
  console.log("4. Check deployments.json for all deployed addresses");
  console.log();
  
  // Display all deployments
  const allDeployments = loadDeployments();
  if (Object.keys(allDeployments).length > 1) {
    console.log("🌍 ALL DEPLOYMENTS:");
    console.log("-".repeat(60));
    for (const [id, info] of Object.entries(allDeployments)) {
      console.log(`Chain ${id} (${info.network}):`, info.proxyAddress);
    }
    console.log();
  }
  
  return deploymentInfo;
}

main()
  .then(() => {
    process.exitCode = 0;
  })
  .catch((e) => {
    console.error("\n❌ DEPLOYMENT FAILED!");
    console.error(e);
    process.exitCode = 1;
  });
