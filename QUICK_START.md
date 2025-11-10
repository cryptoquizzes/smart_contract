# CryptoQuizzes Quick Start Guide 🚀

**Get up and running in 5 minutes!**

---

## 1️⃣ Setup (One Time)

```bash
# Install dependencies
npm install

# Check everything works
npm test
```

---

## 2️⃣ Development Workflow

### Option A: Hardhat Watch Mode (TypeScript)

```bash
# Auto-compile and test on file changes
npm run test:watch
```

Now edit `contracts/CryptoQuizzes.sol` or `test/*.ts` and watch tests re-run automatically! ⚡

---

### Option B: Foundry (3x Faster! ⚡)

```bash
# Auto-compile and test on file changes
npm run test:foundry:watch

# Or one-time test
npm run test:foundry

# With gas reporting
npm run test:foundry:gas
```

**Speed comparison**:
- Hardhat: 5.1 seconds
- Foundry: 1.8 seconds (3x faster!)

---

## 3️⃣ Deploy to Testnet (Sepolia)

### Step 1: Get Testnet ETH
Visit: https://sepoliafaucet.com/

### Step 2: Configure
```bash
cp sepolia.env .env
nano .env  # Add your PRIVATE_KEY and SEPOLIA_RPC_URL
```

### Step 3: Deploy
```bash
# Check balance
npm run check:balance

# Deploy (takes ~30 seconds)
npm run deploy

# Save the proxy address shown!
```

### Step 4: Verify
```bash
npm run verify -- PROXY_ADDRESS
```

Done! Visit https://sepolia.etherscan.io/address/PROXY_ADDRESS 🎉

---

## 4️⃣ Useful Commands

```bash
# Development
npm test                    # Run Hardhat tests
npm run test:watch          # Watch mode (auto-test)
npm run test:foundry        # Run Foundry tests (faster!)
npm run test:foundry:watch  # Foundry watch mode

# Compilation
npm run compile             # Compile contracts
npm run clean               # Clean artifacts
npm run size                # Check bytecode size

# Deployment
npm run check:balance       # Check deployer wallet
npm run deploy              # Deploy to Sepolia
npm run verify -- ADDRESS   # Verify on Etherscan
npm run upgrade             # Upgrade existing deployment

# Mainnet (⚠️ Only after audit!)
npm run deploy:mainnet      # Deploy to mainnet
npm run check:balance:mainnet
npm run verify:mainnet -- ADDRESS
```

---

## 5️⃣ Common Tasks

### Create a Quiz (Testnet)

```bash
npx hardhat console --network sepolia

# Attach to contract
const CryptoQuizzes = await ethers.getContractFactory("CryptoQuizzes");
const cq = await CryptoQuizzes.attach("PROXY_ADDRESS");

# Deploy test token
const TestERC20 = await ethers.getContractFactory("TestERC20");
const usdc = await TestERC20.deploy("Test USDC", "TUSDC", 6);
await usdc.waitForDeployment();
const usdcAddr = await usdc.getAddress();

# Add token
await cq.setAcceptedToken(usdcAddr, true, 1_000_000n);

# Create quiz (see DEPLOYMENT_GUIDE.md for full example)
```

---

## 6️⃣ Before Mainnet

**Complete this checklist first!** (See DEPLOYMENT_GUIDE.md)

- [ ] Professional audit (Trail of Bits, OpenZeppelin, etc.)
- [ ] Testnet running 30+ days
- [ ] Multi-sig wallet setup
- [ ] Bug bounty program
- [ ] All HIGH/MEDIUM audit findings resolved
- [ ] Monitoring/alerts configured
- [ ] Emergency procedures documented

---

## 📚 Full Documentation

- **DEPLOYMENT_GUIDE.md** - Complete deployment instructions
- **AUDIT_REPORT.md** - Security audit findings
- **SLITHER_SUMMARY.md** - Static analysis results
- **CHANGES_v1.1.md** - Latest changes

---

## 🆘 Help

### Contract too large?
```bash
npm run size
# Should be < 24576 bytes
# Currently: 23,492 bytes ✅
```

### Tests failing?
```bash
npm run clean
npm run compile
npm test
```

### Deployment failed?
```bash
# Check balance
npm run check:balance

# Check gas price
# Edit hardhat.config.js network settings
```

### Need faster compilation?
```bash
# Use Foundry instead of Hardhat
npm run test:foundry:watch
```

---

## 🎯 Recommended Workflow

**For Development**:
```bash
# Terminal 1: Watch mode
npm run test:foundry:watch

# Terminal 2: Edit files
# code contracts/CryptoQuizzes.sol

# Tests auto-run on save! ⚡
```

**For Deployment**:
```bash
# 1. Test locally
npm test

# 2. Check contract size
npm run size

# 3. Deploy to testnet
npm run check:balance
npm run deploy

# 4. Verify
npm run verify -- PROXY_ADDRESS

# 5. Test on testnet
# (Create quiz, test flow, monitor for weeks)

# 6. Only then mainnet (after audit!)
```

---

**Status**: ✅ v1.1 Ready for testnet deployment  
**Next**: Deploy to Sepolia → Test for 30 days → Professional audit → Mainnet

🚀 **Happy Building!**
