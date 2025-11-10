# 🚀 Arbitrum Sepolia Deployment Guide

## ✅ Local Tests Passed!

All 9 smart contract tests passed successfully:
- ✓ rewards top scorers by accuracy then reveal order
- ✓ auto finalizes winners when a claim is made
- ✓ breaks ties by reveal order when scores match
- ✓ keeps referral rewards reserved until claim
- ✓ supports multi-token entry and claimAuto
- ✓ supports permit registration and winner claims
- ✓ pause blocks commits and resumes afterwards
- ✓ access control guards admin setters
- ✓ rejects fee-on-transfer tokens on register

---

## 📍 Deployment Configuration

### Your Deployment Address
```
0x3FF441B3542fd19aC0d9f5F919B2B2b18050e26a
```

### Network Details
```
Network: Arbitrum Sepolia
Chain ID: 421614
RPC URL: https://sepolia-rollup.arbitrum.io/rpc
Block Explorer: https://sepolia.arbiscan.io
```

### Smart Contract Configuration
```
Fee Recipient: 0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb
Platform Fee: 5% (500 basis points)
Max Winners: 20% of participants
Referral Fee: 3%
```

---

## 💰 Get Testnet ETH

**IMPORTANT:** You need testnet ETH on Arbitrum Sepolia to deploy!

### Faucets (Choose one or both):

1. **QuickNode Faucet** (Recommended)
   ```
   https://faucet.quicknode.com/arbitrum/sepolia
   ```
   - Amount: 0.05 ETH
   - Frequency: Once per 24 hours
   - No account required

2. **Alchemy Faucet**
   ```
   https://www.alchemy.com/faucets/arbitrum-sepolia
   ```
   - Amount: 0.1 ETH
   - Requires Alchemy account
   - More generous amount

3. **Chainlink Faucet**
   ```
   https://faucets.chain.link/arbitrum-sepolia
   ```
   - Amount: 0.001 ETH
   - Testnet LINK also available

**Send testnet ETH to:** `0x3FF441B3542fd19aC0d9f5F919B2B2b18050e26a`

---

## 🚀 Deployment Steps

### Option 1: Automated (Recommended)

Run the automated test and deployment script:

```bash
cd /Users/meshachishaya/cryptoquizzes_smart_contract
./test-and-deploy.sh
```

This script will:
1. ✓ Check your balance
2. ✓ Install dependencies
3. ✓ Compile contracts
4. ✓ Run all tests
5. ✓ Deploy to Arbitrum Sepolia
6. ✓ Show contract address

### Option 2: Manual

```bash
# 1. Install dependencies
npm install

# 2. Run tests
npm test

# 3. Deploy
npx hardhat run scripts/deploy.js --network arbitrumSepolia
```

---

## 🔍 Verify Deployment

After deployment, verify your contract on Arbiscan:

```bash
npx hardhat verify --network arbitrumSepolia <CONTRACT_ADDRESS>
```

Example:
```bash
npx hardhat verify --network arbitrumSepolia 0x1234567890123456789012345678901234567890
```

---

## 📝 Post-Deployment Steps

### 1. Update Frontend Configuration

Update `/packages/web/src/lib/gameActions.ts`:

```typescript
// Line ~21
export const GAME_WALLET = '0xYourDeployedProxyAddress' as Address;

// Add Arbitrum Sepolia to SUPPORTED_TOKENS
421614: {
  address: '0xYourUSDTAddress' as Address,
  symbol: 'USDT',
  name: 'Tether USD',
  decimals: 6,
  balance: '0',
  network: 'Arbitrum Sepolia',
},
```

### 2. Configure Accepted Tokens

After deployment, set accepted tokens:

```bash
# Connect to the deployed contract
npx hardhat console --network arbitrumSepolia
```

Then run:
```javascript
const CryptoQuizzes = await ethers.getContractFactory("CryptoQuizzes");
const quiz = await CryptoQuizzes.attach("0xYourProxyAddress");

// Set USDT as accepted token (example address)
await quiz.setAcceptedToken(
  "0xUSDTAddress",  // Token address
  true,              // Accepted
  "1000000"         // Min entry (1 USDT with 6 decimals)
);
```

### 3. Grant Quiz Admin Role

The deployer is automatically a quiz admin. To add more admins:

```javascript
await quiz.grantQuizAdmin("0xAdminAddress");
```

### 4. Test the Contract

Create a test quiz:

```javascript
// Example: Create a quiz starting in 5 minutes
const now = Math.floor(Date.now() / 1000);
const start = now + 300; // 5 minutes
const commitDeadline = start + 600; // 10 minutes
const revealDeadline = commitDeadline + 300; // 5 minutes
const claimDeadline = revealDeadline + 3600; // 1 hour

const questionCommits = [
  ethers.keccak256(ethers.toUtf8Bytes("answer1salt1")),
  ethers.keccak256(ethers.toUtf8Bytes("answer2salt2")),
  // ... up to 10 questions
];

await quiz.createQuiz(
  "0xUSDTAddress",
  "1000000", // 1 USDT
  start,
  commitDeadline,
  revealDeadline,
  claimDeadline,
  questionCommits
);
```

---

## 🔐 Security Checklist

- [x] Private key stored securely (.env is gitignored)
- [x] Fee recipient address verified
- [x] Platform fee set to reasonable amount (5%)
- [x] Tests passed before deployment
- [x] Using UUPS upgradeable pattern
- [x] Contract owner can upgrade implementation
- [x] Quiz admin role for quiz creation

---

## 🛠️ Useful Commands

### Check Balance
```bash
npx hardhat run scripts/check-balance.js --network arbitrumSepolia
```

### Get Contract Info
```bash
# Get implementation address
npx hardhat run scripts/get-impl.js --network arbitrumSepolia

# Check admin recipient
# (Run in hardhat console)
await quiz.adminRecipient()
```

### Upgrade Contract (Future)
```bash
npx hardhat run scripts/upgrade.js --network arbitrumSepolia
```

---

## 📊 Network Specs

### Arbitrum Sepolia
```
Chain ID: 421614
Currency: ETH
Type: Testnet
Parent: Ethereum Sepolia

Block Time: ~0.25 seconds
Finality: ~13 minutes (L1 confirmation)
Gas Token: ETH
```

### Why Arbitrum Sepolia?
- ✅ Very low fees (~$0.001 per transaction)
- ✅ Fast confirmations (~0.25s blocks)
- ✅ EVM compatible (same as Ethereum)
- ✅ Great for testing before mainnet
- ✅ Free testnet ETH available

---

## 🔗 Useful Links

### Network
- **RPC URL:** https://sepolia-rollup.arbitrum.io/rpc
- **Block Explorer:** https://sepolia.arbiscan.io
- **Chainlist:** https://chainlist.org/?search=arbitrum+sepolia

### Documentation
- **Arbitrum Docs:** https://docs.arbitrum.io
- **Hardhat Docs:** https://hardhat.org/docs
- **OpenZeppelin:** https://docs.openzeppelin.com/contracts

### Tools
- **Faucets:** See "Get Testnet ETH" section above
- **Bridge:** https://bridge.arbitrum.io/?l2ChainId=421614
- **Gas Tracker:** https://arbiscan.io/gastracker

---

## 🐛 Troubleshooting

### "insufficient funds" error
- Get more testnet ETH from faucets above
- Wait 1-2 minutes after requesting from faucet

### "nonce too high" error
```bash
# Reset nonce
npx hardhat clean
rm -rf cache artifacts
```

### "contract not verified" on Arbiscan
```bash
# Verify manually
npx hardhat verify --network arbitrumSepolia <ADDRESS>
```

### "transaction underpriced" error
- Network might be congested
- Wait a few minutes and try again
- Or increase gas price in hardhat.config.js

---

## 📈 Next Steps After Deployment

1. ✅ Save the proxy contract address
2. ✅ Verify contract on Arbiscan
3. ✅ Configure accepted tokens (USDT/USDC)
4. ✅ Update frontend with contract address
5. ✅ Create a test quiz
6. ✅ Test full flow: register → commit → reveal → claim
7. ✅ Deploy to mainnet when ready

---

## 🎉 Success Indicators

After successful deployment, you should see:

```
✅ CryptoQuizzes proxy deployed at: 0x...
✅ Implementation address: 0x...
✅ Admin recipient: 0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb
✅ Platform fee: 500 (5%)
✅ Quiz admin granted: 0x3FF441B3542fd19aC0d9f5F919B2B2b18050e26a
```

---

**Ready to deploy? Run:** `./test-and-deploy.sh`

**Need help? Check the troubleshooting section above!** 🚀
