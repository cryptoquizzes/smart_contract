# CryptoQuizzes Deployment Guide

**Version**: 1.1 (with MAX_PARTICIPANTS and no claim expiration)  
**Last Updated**: November 10, 2025

---

## Table of Contents
1. [Development Workflow](#development-workflow)
2. [Testnet Deployment (Sepolia)](#testnet-deployment-sepolia)
3. [Mainnet Deployment](#mainnet-deployment)
4. [Post-Deployment Checklist](#post-deployment-checklist)
5. [Troubleshooting](#troubleshooting)

---

## Development Workflow

### Option 1: Hardhat (TypeScript-friendly)

#### Setup
```bash
# Install dependencies
npm install

# Watch mode - auto-compile and test on file changes
npx hardhat watch test

# Or just watch compilation
npx hardhat watch compilation
```

#### Commands
```bash
# Compile (with IR optimization - slow but necessary)
npx hardhat compile

# Run tests
npx hardhat test
npx hardhat test test/CryptoQuizzes.test.ts

# Fast dev mode (no IR optimization - NOT for production)
HARDHAT_CONFIG=hardhat.config.dev.js npx hardhat test

# Clean and recompile
npx hardhat clean && npx hardhat compile

# Check contract size
npx hardhat compile && cat out/CryptoQuizzes.sol/CryptoQuizzes.json | jq -r '.deployedBytecode.object' | sed 's/^0x//' | wc -c | awk '{print ($1-1)/2 " bytes"}'
```

---

### Option 2: Foundry (MUCH FASTER! ⚡)

#### Why Foundry?
- **5-10x faster** compilation than Hardhat
- Written in Rust (optimized)
- Better gas reporting
- Fuzz testing built-in

#### Commands
```bash
# Compile (FAST - 1-2 seconds vs Hardhat's 5 seconds)
forge build

# Run tests
forge test

# Run tests with gas reporting
forge test --gas-report

# Run specific test
forge test --match-test testFullFlow

# Watch mode (auto-compile and test)
forge test --watch

# Coverage
forge coverage

# Format code
forge fmt
```

#### Speed Comparison
```bash
# Hardhat (5.1 seconds)
$ time npx hardhat compile
real    0m5.159s

# Foundry (1-2 seconds)
$ time forge build
real    0m1.832s
```

**Winner**: Foundry is **~3x faster** ⚡

---

## Testnet Deployment (Sepolia)

### Prerequisites

1. **Get Sepolia ETH**:
   - Faucet: https://sepoliafaucet.com/
   - Alchemy: https://sepoliafaucet.com/
   - Need: ~0.1 ETH for deployment + testing

2. **Get RPC URL**:
   - Alchemy: https://dashboard.alchemy.com/
   - Infura: https://infura.io/
   - Free tier is sufficient

3. **Prepare Wallet**:
   - Create new wallet for testnet (don't use mainnet keys)
   - Export private key from MetaMask

---

### Step 1: Configure Environment

```bash
# Copy example
cp .env.example .env

# Edit .env with your values
nano .env
```

**Required variables**:
```bash
# Deployer wallet
PRIVATE_KEY=0xYOUR_PRIVATE_KEY_HERE

# Sepolia RPC
SEPOLIA_RPC_URL=https://eth-sepolia.g.alchemy.com/v2/YOUR_API_KEY

# Fee recipient (your address or test address)
FEE_RECIPIENT=0xYOUR_WALLET_ADDRESS

# Platform fee (500 = 5%, max 2500 = 25%)
PLATFORM_FEE_BPS=500

# Optional: Pre-configure accepted tokens
# ACCEPTED_TOKENS=0xTokenAddress1,0xTokenAddress2
# MIN_ENTRY=1000000,1000000000000000000

# Optional: Etherscan for verification
ETHERSCAN_API_KEY=YOUR_ETHERSCAN_API_KEY
```

---

### Step 2: Deploy to Sepolia

```bash
# Check deployer balance
npx hardhat run scripts/check-balance.js --network sepolia

# Deploy (will deploy UUPS proxy + implementation)
npm run deploy

# Or manually
npx hardhat run scripts/deploy.js --network sepolia
```

**Expected output**:
```
Deployer: 0xYourAddress
CryptoQuizzes proxy deployed at: 0xProxyAddress...
Done.
```

**Save the proxy address** - you'll need it!

---

### Step 3: Verify on Etherscan

```bash
# Verify (makes contract readable on Etherscan)
npx hardhat verify --network sepolia PROXY_ADDRESS

# Or verify implementation manually
npx hardhat verify --network sepolia IMPLEMENTATION_ADDRESS
```

---

### Step 4: Configure Tokens

```bash
# Open Hardhat console
npx hardhat console --network sepolia

# Attach to deployed contract
const CryptoQuizzes = await ethers.getContractFactory("CryptoQuizzes");
const cq = await CryptoQuizzes.attach("PROXY_ADDRESS");

# Deploy test token (for testing)
const TestERC20 = await ethers.getContractFactory("TestERC20");
const usdc = await TestERC20.deploy("Test USDC", "TUSDC", 6);
await usdc.waitForDeployment();
const usdcAddr = await usdc.getAddress();
console.log("Test USDC:", usdcAddr);

# Add token to allowlist
await cq.setAcceptedToken(usdcAddr, true, 1_000_000n); // 1 USDC minimum

# Verify
console.log("Token accepted:", await cq.acceptedTokens(usdcAddr));
```

---

### Step 5: Create Test Quiz

```bash
# Still in console...

# Mint tokens to your wallet
await usdc.mint("YOUR_WALLET", 1000_000_000n); // 1000 USDC

# Approve contract
await usdc.approve(await cq.getAddress(), 10_000_000n);

# Create quiz
const now = Math.floor(Date.now() / 1000);
const start = now + 180; // 3 minutes from now
const commitDeadline = start + 300; // 5 minutes to commit
const revealDeadline = commitDeadline + 300; // 5 minutes to reveal
const claimDeadline = revealDeadline + 3600; // 1 hour to claim (but winners can claim forever!)

// Question: "What is Bitcoin?" -> answer: "bitcoin"
const question = "bitcoin";
const salt = ethers.hexlify(ethers.randomBytes(32));
const commitment = ethers.keccak256(ethers.solidityPacked(["string", "bytes32"], [question, salt]));

// Create quiz with question commitment array
const tx = await cq.createQuiz(
  usdcAddr,
  1_000_000n, // 1 USDC entry
  start,
  commitDeadline,
  revealDeadline,
  claimDeadline,
  [commitment] // Array of question commitments
);
await tx.wait();

const quizId = await cq.quizCount();
console.log("Quiz created! ID:", quizId.toString());

// Save salt for reveal later!
console.log("SAVE THIS SALT:", salt);
```

---

### Step 6: Test Full Flow

```bash
# 1. Register before start (from different wallet ideally)
await cq.register(quizId);

# 2. Wait for start, then commit answer
const answerCommit = ethers.keccak256(ethers.encode(["string[]", "bytes32"], [["bitcoin"], userSalt]));
await cq.commitAnswer(quizId, answerCommit);

# 3. After commit deadline, reveal solution (creator only)
await cq.revealSolution(quizId, [question], [salt]);

# 4. Reveal answers (participants)
await cq.revealAnswer(quizId, ["bitcoin"], userSalt);

# 5. After reveal deadline, claim prizes
await cq.claimAuto(quizId, ethers.ZeroAddress);

console.log("Full flow complete! ✅");
```

---

### Step 7: Monitor on Etherscan

Visit: `https://sepolia.etherscan.io/address/PROXY_ADDRESS`

Check:
- ✅ Contract verified
- ✅ Transactions showing up
- ✅ Events emitted correctly
- ✅ Token balances changing

---

## Mainnet Deployment

### ⚠️ CRITICAL PRE-DEPLOYMENT CHECKLIST

**DO NOT deploy to mainnet until ALL of these are complete:**

#### Security ✅
- [ ] Professional audit completed (Trail of Bits, OpenZeppelin, Consensys Diligence)
- [ ] All HIGH/MEDIUM findings addressed
- [ ] Slither analysis clean (already done ✅)
- [ ] Testnet running for 30+ days without issues
- [ ] Bug bounty program set up (Immunefi recommended)

#### Governance 🔐
- [ ] Multi-sig wallet deployed (Gnosis Safe)
- [ ] Contract ownership transferred to multi-sig
- [ ] 3-of-5 or 4-of-7 signature threshold
- [ ] Emergency pause procedures documented
- [ ] Timelock on critical functions (optional but recommended)

#### Testing 🧪
- [ ] All tests passing (currently 9/9 ✅)
- [ ] Fuzz tests for distribution logic
- [ ] Edge case tests (max participants, late claims, etc.)
- [ ] Gas profiling completed
- [ ] Load testing (1000 participants)

#### Operational 🛠️
- [ ] Monitoring dashboard (Tenderly, Defender)
- [ ] Alert system for suspicious activity
- [ ] Emergency response runbook
- [ ] Team trained on incident response
- [ ] Insurance considered (Nexus Mutual, etc.)

#### Legal ⚖️
- [ ] Terms of Service written
- [ ] Privacy policy
- [ ] Regulatory compliance reviewed
- [ ] Entity structure (if needed)

---

### Mainnet Deployment Steps

**Only proceed after checklist above is 100% complete!**

#### 1. Prepare Mainnet Environment

```bash
# Create mainnet .env (NEVER commit this!)
cp .env.example .env.mainnet

# Edit with REAL values
nano .env.mainnet
```

**Mainnet .env**:
```bash
# CRITICAL: Use hardware wallet or secure key management!
PRIVATE_KEY=0xYOUR_SECURE_MAINNET_KEY

# Mainnet RPC (Alchemy/Infura prod tier)
MAINNET_RPC_URL=https://eth-mainnet.g.alchemy.com/v2/YOUR_KEY

# Multi-sig address as fee recipient
FEE_RECIPIENT=0xYOUR_GNOSIS_SAFE_ADDRESS

# Final platform fee (start conservative)
PLATFORM_FEE_BPS=500  # 5%

# Etherscan API key for verification
ETHERSCAN_API_KEY=YOUR_REAL_KEY
```

---

#### 2. Final Checks

```bash
# Compile with production settings
npx hardhat clean
npx hardhat compile

# Verify bytecode size
cat out/CryptoQuizzes.sol/CryptoQuizzes.json | jq -r '.deployedBytecode.object' | sed 's/^0x//' | wc -c | awk '{print ($1-1)/2 " bytes"}'
# Must be < 24576 bytes

# Run full test suite
npx hardhat test

# Run Foundry tests
forge test

# Dry run deployment (forked mainnet)
npx hardhat run scripts/deploy.js --network hardhat
```

---

#### 3. Deploy to Mainnet

```bash
# Use mainnet config
cp .env.mainnet .env

# Check deployer balance (need ~0.5-1 ETH for deployment + gas buffer)
npx hardhat run scripts/check-balance.js --network mainnet

# DEPLOY (point of no return!)
npx hardhat run scripts/deploy.js --network mainnet

# Immediately save output:
# Proxy Address: 0x...
# Implementation Address: 0x...
```

---

#### 4. Verify on Etherscan

```bash
# Verify proxy
npx hardhat verify --network mainnet PROXY_ADDRESS "FEE_RECIPIENT" "500"

# Verify implementation
npx hardhat verify --network mainnet IMPLEMENTATION_ADDRESS
```

---

#### 5. Transfer Ownership to Multi-Sig

```bash
# CRITICAL: Do this immediately after deployment!
npx hardhat console --network mainnet

const CryptoQuizzes = await ethers.getContractFactory("CryptoQuizzes");
const cq = await CryptoQuizzes.attach("PROXY_ADDRESS");

// Transfer to Gnosis Safe
await cq.transferOwnership("GNOSIS_SAFE_ADDRESS");

// Verify (should be Gnosis Safe now)
console.log("New owner:", await cq.owner());
```

---

#### 6. Configure Accepted Tokens

```bash
# From Gnosis Safe UI or console (requires multi-sig)

# Add USDC (Ethereum mainnet)
await cq.setAcceptedToken(
  "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", // USDC
  true,
  1_000_000n // 1 USDC minimum
);

# Add DAI
await cq.setAcceptedToken(
  "0x6B175474E89094C44Da98b954EedeAC495271d0F", // DAI
  true,
  ethers.parseUnits("1", 18) // 1 DAI minimum
);

# Add USDT
await cq.setAcceptedToken(
  "0xdAC17F958D2ee523a2206206994597C13D831ec7", // USDT
  true,
  1_000_000n // 1 USDT minimum (6 decimals)
);
```

---

#### 7. Set Up Monitoring

**Tenderly** (recommended):
```bash
# Install Tenderly CLI
npm install -g @tenderly/cli

# Login
tenderly login

# Add project monitoring
tenderly monitoring add PROXY_ADDRESS --network mainnet
```

**OpenZeppelin Defender**:
- Go to https://defender.openzeppelin.com/
- Add contract address
- Set up alerts for:
  - Large deposits
  - Ownership changes
  - Pause events
  - Unusual transaction patterns

---

#### 8. Announce Deployment

```bash
# Verify on Etherscan
# https://etherscan.io/address/PROXY_ADDRESS

# Check:
✅ Contract verified
✅ Ownership = Gnosis Safe
✅ Accepted tokens configured
✅ Platform fee correct
✅ Monitoring active

# Announce:
- Twitter/X
- Discord
- Documentation site
- Audit report published
```

---

## Post-Deployment Checklist

### Immediate (Day 1)
- [ ] Verify contract on Etherscan
- [ ] Transfer ownership to multi-sig
- [ ] Configure accepted tokens
- [ ] Set up monitoring/alerts
- [ ] Test create quiz with small amounts
- [ ] Test full flow with team

### Week 1
- [ ] Soft launch with limited caps
- [ ] Monitor gas costs
- [ ] Check all events emitting correctly
- [ ] Verify token accounting
- [ ] Test emergency pause

### Week 2-4
- [ ] Gradually increase limits
- [ ] Monitor for edge cases
- [ ] Collect user feedback
- [ ] Test upgrade mechanism (testnet)
- [ ] Review incident response procedures

### Ongoing
- [ ] Weekly security reviews
- [ ] Monitor for suspicious activity
- [ ] Track token balances
- [ ] Community engagement
- [ ] Plan future upgrades

---

## Troubleshooting

### "Insufficient funds for gas"
```bash
# Check balance
npx hardhat run scripts/check-balance.js --network sepolia

# Get more testnet ETH
# https://sepoliafaucet.com/
```

### "Nonce too high"
```bash
# Reset nonce in MetaMask: Settings > Advanced > Reset Account
```

### "Contract size exceeds limit"
```bash
# Check current size
cat out/CryptoQuizzes.sol/CryptoQuizzes.json | jq -r '.deployedBytecode.object' | sed 's/^0x//' | wc -c | awk '{print ($1-1)/2 " bytes"}'

# If > 24576, you need to optimize or split contract
# Current: 23,492 bytes ✅
```

### "Transaction underpriced"
```bash
# Increase gas price in hardhat.config.js
networks: {
  sepolia: {
    url: SEPOLIA_RPC_URL,
    accounts,
    gasPrice: 20000000000, // 20 gwei
  }
}
```

### "Proxy deployment failed"
```bash
# Check OpenZeppelin upgrades compatibility
npx hardhat compile
# Ensure no storage layout conflicts
```

### Contract not verified on Etherscan
```bash
# Try manual verification
npx hardhat verify --network sepolia PROXY_ADDRESS "FEE_RECIPIENT" "500"

# Or via Etherscan UI with:
- Compiler: 0.8.28
- Optimization: Yes (200 runs)
- viaIR: Yes
```

---

## Upgrade Procedure (UUPS)

### Testnet Upgrade
```bash
# 1. Deploy new implementation
npx hardhat run scripts/upgrade.js --network sepolia

# 2. Update .env with new PROXY_ADDRESS
PROXY_ADDRESS=0xYourProxyAddress

# 3. Test upgraded contract
npx hardhat test --network sepolia
```

### Mainnet Upgrade
```bash
# 1. Test upgrade on testnet first!
# 2. Audit new implementation
# 3. Prepare upgrade transaction via Gnosis Safe
# 4. Get multi-sig approvals
# 5. Execute upgrade
# 6. Verify new implementation
# 7. Test functionality
# 8. Announce upgrade
```

---

## Resources

### Documentation
- Hardhat: https://hardhat.org/docs
- Foundry: https://book.getfoundry.sh/
- OpenZeppelin Upgrades: https://docs.openzeppelin.com/upgrades-plugins
- Gnosis Safe: https://docs.safe.global/

### Security
- Slither: https://github.com/crytic/slither
- Mythril: https://github.com/ConsenSys/mythril
- Trail of Bits: https://www.trailofbits.com/
- Immunefi: https://immunefi.com/

### Monitoring
- Tenderly: https://tenderly.co/
- OpenZeppelin Defender: https://defender.openzeppelin.com/
- Etherscan: https://etherscan.io/

### Testnets
- Sepolia Faucet: https://sepoliafaucet.com/
- Alchemy Faucet: https://www.alchemy.com/faucets/ethereum-sepolia

---

## Quick Reference

### Development
```bash
# Hardhat watch mode
npx hardhat watch test

# Foundry watch mode (faster)
forge test --watch

# Run specific test
npx hardhat test test/CryptoQuizzes.test.ts
forge test --match-test testName
```

### Deployment
```bash
# Testnet
npm run deploy  # or npx hardhat run scripts/deploy.js --network sepolia

# Mainnet (after checklist!)
npx hardhat run scripts/deploy.js --network mainnet
```

### Verification
```bash
npx hardhat verify --network sepolia PROXY_ADDRESS
npx hardhat verify --network mainnet PROXY_ADDRESS
```

### Console
```bash
# Testnet
npx hardhat console --network sepolia

# Mainnet (read-only recommended)
npx hardhat console --network mainnet
```

---

**Last Updated**: November 10, 2025  
**Contract Version**: 1.1 (MAX_PARTICIPANTS, no claim expiration)  
**Bytecode Size**: 23,492 / 24,576 bytes (95.6%)

**Status**: ✅ Ready for testnet, ⚠️ Mainnet requires professional audit + multi-sig
