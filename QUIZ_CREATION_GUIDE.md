# 🎮 Quiz Creation Guide

Complete guide for creating and managing quizzes on the CryptoQuizzes platform.

---

## Quick Start

### 1. Prerequisites

```bash
# Ensure contract is deployed
npm run deploy:bsc  # or your target network

# Set environment variables
export CONTRACT_ADDRESS=0x...
export PRIVATE_KEY=0x...  # Admin wallet with QUIZ_ADMIN_ROLE
```

### 2. Create a Test Quiz

```bash
# Create one quiz starting in 10 minutes
npm run quiz:create

# Custom timing (30 minutes)
START_DELAY_MINUTES=30 npm run quiz:create
```

### 3. Create Daily Schedule (12 games)

```bash
# Dry run first (test without submitting)
npm run quiz:daily:dry

# Create on mainnet
npm run quiz:daily:bsc
```

---

## Usage Examples

### Example 1: Quick Test on Sepolia

```bash
# 1. Deploy contract
npm run deploy

# 2. Get contract address from output
export CONTRACT_ADDRESS=0x1234...

# 3. Create test quiz
npm run quiz:create:local

# 4. Players can now register via frontend!
```

### Example 2: Production Daily Schedule

```bash
# Run this daily at midnight via cron
CONTRACT_ADDRESS=0x... npm run quiz:daily:bsc
```

**Output:**
```
🎮 Creating Daily Quizzes - 12 games every 2 hours
================================================================

📍 Contract: 0x1234567890abcdef...

🕐 Creating quiz for 0:00
   📤 Transaction submitted: 0xabc...
   ✅ Quiz created! ID: 1

🕐 Creating quiz for 2:00
   📤 Transaction submitted: 0xdef...
   ✅ Quiz created! ID: 2

...

================================================================
📊 Summary
================================================================
✅ Successful: 12
❌ Failed: 0
📋 Total: 12
```

### Example 3: Custom Entry Fee

```bash
# 5 USDT entry fee
ENTRY_FEE=5 npm run quiz:create
```

---

## npm Scripts Reference

| Script | Description | Network |
|--------|-------------|---------|
| `npm run quiz:create` | Create single quiz | Sepolia |
| `npm run quiz:create:local` | Create on local node | Localhost |
| `npm run quiz:create:bsc` | Create on BSC | Mainnet |
| `npm run quiz:create:base` | Create on Base | Mainnet |
| `npm run quiz:daily` | Create 12 quizzes | Sepolia |
| `npm run quiz:daily:dry` | Test run (no tx) | Sepolia |
| `npm run quiz:daily:bsc` | Create 12 on BSC | Mainnet |
| `npm run quiz:daily:base` | Create 12 on Base | Mainnet |

---

## Automated Scheduling

### Option 1: Cron Job (Recommended)

Create daily quizzes at midnight:

```bash
# Edit crontab
crontab -e

# Add this line (adjust path)
0 0 * * * cd /path/to/cryptoquizzes_smart_contract && CONTRACT_ADDRESS=0x... npm run quiz:daily:bsc >> /var/log/quiz-creation.log 2>&1
```

**Check logs:**
```bash
tail -f /var/log/quiz-creation.log
```

### Option 2: GitHub Actions

```yaml
# .github/workflows/daily-quizzes.yml
name: Create Daily Quizzes
on:
  schedule:
    - cron: '0 0 * * *'  # Daily at midnight UTC
  workflow_dispatch:     # Manual trigger

jobs:
  create-quizzes:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '20'
      
      - name: Install dependencies
        run: npm install
      
      - name: Create quizzes
        run: npm run quiz:daily:bsc
        env:
          CONTRACT_ADDRESS: ${{ secrets.CONTRACT_ADDRESS }}
          PRIVATE_KEY: ${{ secrets.PRIVATE_KEY }}
```

**Setup secrets in GitHub:**
- `Settings` → `Secrets and variables` → `Actions`
- Add `CONTRACT_ADDRESS` and `PRIVATE_KEY`

### Option 3: AWS Lambda + EventBridge

For serverless automation:

```javascript
// lambda/createQuizzes.js
const { exec } = require('child_process');

exports.handler = async (event) => {
  return new Promise((resolve, reject) => {
    exec(
      'npm run quiz:daily:bsc',
      { 
        cwd: '/tmp/cryptoquizzes_smart_contract',
        env: {
          ...process.env,
          CONTRACT_ADDRESS: process.env.CONTRACT_ADDRESS,
          PRIVATE_KEY: process.env.PRIVATE_KEY
        }
      },
      (error, stdout, stderr) => {
        if (error) {
          console.error(stderr);
          reject(error);
        } else {
          console.log(stdout);
          resolve({ statusCode: 200, body: 'Quizzes created' });
        }
      }
    );
  });
};
```

**EventBridge Rule:**
```
Schedule: cron(0 0 * * ? *)  // Daily at midnight
Target: Lambda function
```

---

## Configuration

### Environment Variables

```bash
# Required
CONTRACT_ADDRESS=0x...  # Deployed contract address
PRIVATE_KEY=0x...       # Admin wallet private key

# Optional
START_DELAY_MINUTES=10  # Minutes until game starts (default: 10)
ENTRY_FEE=1             # Entry fee in USDT (default: 1)
TOKEN_ADDRESS=0x...     # Payment token (default: USDT)
DRY_RUN=true            # Test mode, no transactions
BACKEND_API_URL=http... # Backend API for questions
ADMIN_TOKEN=...         # Backend API token
```

### Network-Specific Token Addresses

Update in scripts or environment:

**BSC Mainnet:**
```bash
TOKEN_ADDRESS=0x55d398326f99059fF775485246999027B3197955  # USDT
```

**Base:**
```bash
TOKEN_ADDRESS=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913  # USDC
```

**Arbitrum:**
```bash
TOKEN_ADDRESS=0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9  # USDT
```

---

## Question Management

### Option 1: Backend Integration (Recommended)

Scripts can fetch questions from your backend:

**Backend must provide:**
```
GET /admin/quizzes?category=general&limit=10
Authorization: Bearer <ADMIN_TOKEN>

Response:
{
  "questions": [
    {
      "text": "What is Bitcoin?",
      "answer": "A cryptocurrency",
      "salt": "0x1234...",
      "commit": "0xabcd..."
    }
  ]
}
```

**Configure:**
```bash
BACKEND_API_URL=https://api.cryptoquizzes.com
ADMIN_TOKEN=your_admin_token
```

### Option 2: Manual Questions

Edit `scripts/createDailyQuizzes.ts`:

```typescript
function generateMockQuestions(count: number) {
  return [
    { answer: "Paris", salt: ethers.randomBytes(32) },
    { answer: "Ethereum", salt: ethers.randomBytes(32) },
    // ... add your questions
  ];
}
```

---

## Monitoring & Verification

### Check Created Quizzes

```typescript
// Via Hardhat console
npx hardhat console --network bsc

const contract = await ethers.getContractAt("CryptoQuizzes", "0x...");
const quizCount = await contract.quizCount();
console.log("Total quizzes:", quizCount);

const quiz = await contract.quizzes(1);
console.log("Quiz 1:", {
  start: new Date(quiz.start * 1000),
  registeredCount: quiz.registeredCount,
  entryFee: ethers.formatUnits(quiz.entryFee, 6)
});
```

### Block Explorer

Check transactions on:
- **BSC:** bscscan.com
- **Base:** basescan.org
- **Arbitrum:** arbiscan.io

Search for `QuizCreated` events.

---

## Troubleshooting

### "Insufficient funds"
```bash
# Check wallet balance
npx hardhat run scripts/check-balance.js --network bsc

# Need: ~0.01 BNB per quiz × 12 = 0.12 BNB for daily batch
```

### "Transaction underpriced"
Gas price too low. Options:
1. Wait for lower gas prices
2. Increase gas in hardhat.config
3. Retry transaction

### "Already passed" (all quizzes skipped)
Script only creates future quizzes. Solutions:
1. Run earlier in the day
2. Manually create with custom times
3. Adjust schedule in script

### "Role not granted"
Admin doesn't have `QUIZ_ADMIN_ROLE`:

```typescript
// Grant role via contract owner
const QUIZ_ADMIN_ROLE = ethers.keccak256(ethers.toUtf8Bytes("QUIZ_ADMIN_ROLE"));
await contract.grantRole(QUIZ_ADMIN_ROLE, adminAddress);
```

---

## Best Practices

### 1. **Always Test First**
```bash
# Dry run
DRY_RUN=true npm run quiz:daily

# Testnet
npm run quiz:create
```

### 2. **Monitor Gas Prices**
```bash
# Check gas before large batches
curl https://gasstation.polygon.technology/v2
```

### 3. **Keep Backups**
Save question answers/salts for revealing:
```bash
npm run quiz:create > quiz-details-$(date +%Y%m%d).log
```

### 4. **Schedule Wisely**
- Run at low-traffic times (midnight UTC)
- Stagger transactions (2s delay between)
- Monitor for failures

### 5. **Security**
- Use `.env` for secrets (gitignored)
- Rotate admin keys regularly
- Use multi-sig for production
- Test recovery procedures

---

## Support & Debugging

### Enable Verbose Logging

```bash
DEBUG=* npm run quiz:create
```

### Check Contract State

```typescript
// scripts/debugQuiz.ts
const quiz = await contract.quizzes(quizId);
console.log({
  creator: quiz.creator,
  token: quiz.token,
  entryFee: ethers.formatUnits(quiz.entryFee, 6),
  start: new Date(quiz.start * 1000).toISOString(),
  registeredCount: quiz.registeredCount.toString()
});
```

### Common Issues

| Issue | Solution |
|-------|----------|
| Nonce too low | Wait, then retry |
| Gas estimation failed | Check contract state, increase gas limit |
| Transaction timeout | Increase timeout in hardhat.config |
| Contract not deployed | Run deploy script first |

---

## Next Steps

After creating quizzes:

1. **Backend** monitors contract for `QuizCreated` events
2. **Frontend** displays upcoming games with participant counts
3. **Users** register via `contract.register(quizId)`
4. **Backend** starts streaming at `quiz.start` time
5. **Winners** claim via `contract.claimPrize()`

See `INTEGRATION_COMPLETE.md` for full system flow.

---

**Happy Quiz Creating!** 🎮🎉
