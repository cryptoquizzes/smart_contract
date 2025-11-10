# Admin Scripts

Scripts for creating and managing quizzes on the CryptoQuizzes smart contract.

## Setup

1. **Configure environment variables:**
```bash
# .env file
CONTRACT_ADDRESS=0x...  # Deployed contract address
ADMIN_TOKEN=...         # Backend API admin token (optional)
BACKEND_API_URL=http://localhost:8001  # Backend URL (optional)
```

2. **Ensure you have admin/quiz creator role:**
   - Contract must have granted you `QUIZ_ADMIN_ROLE`
   - Or you must be the contract owner

---

## Scripts

### 1. Create Daily Quizzes (12 games)

Creates 12 quizzes scheduled every 2 hours for the next 24 hours.

**Usage:**
```bash
# Dry run (test without submitting)
DRY_RUN=true npx hardhat run scripts/createDailyQuizzes.ts --network bscTestnet

# Create on testnet
CONTRACT_ADDRESS=0x... npx hardhat run scripts/createDailyQuizzes.ts --network bscTestnet

# Create on mainnet
CONTRACT_ADDRESS=0x... npx hardhat run scripts/createDailyQuizzes.ts --network bsc
```

**Configuration:**
- `CONTRACT_ADDRESS` - Deployed contract address (required)
- `DRY_RUN` - Set to "true" to test without submitting (optional)
- `BACKEND_API_URL` - Backend API to fetch questions (optional, defaults to mock)
- `ADMIN_TOKEN` - Admin token for backend API (optional)

**Output:**
```
✅ Successful: 12
📋 Total: 12

📝 Created Quizzes:
   0:00 (12:00:00 AM) - Quiz ID: 1 - Tx: 0x1234567...
   2:00 (2:00:00 AM) - Quiz ID: 2 - Tx: 0xabcdef0...
   ...
```

---

### 2. Create Single Quiz (for testing)

Creates one quiz starting in 10 minutes (configurable).

**Usage:**
```bash
# Create quiz starting in 10 minutes
CONTRACT_ADDRESS=0x... npx hardhat run scripts/createSingleQuiz.ts --network bscTestnet

# Create quiz starting in 30 minutes
CONTRACT_ADDRESS=0x... START_DELAY_MINUTES=30 \
  npx hardhat run scripts/createSingleQuiz.ts --network bscTestnet

# Custom entry fee (2 USDT)
CONTRACT_ADDRESS=0x... ENTRY_FEE=2 \
  npx hardhat run scripts/createSingleQuiz.ts --network bscTestnet
```

**Configuration:**
- `CONTRACT_ADDRESS` - Deployed contract address (required)
- `START_DELAY_MINUTES` - Minutes until game starts (default: 10)
- `ENTRY_FEE` - Entry fee in USDT (default: 1)
- `TOKEN_ADDRESS` - Payment token address (default: USDT)

**Output:**
```
✅ Quiz Created!
Quiz ID: 123
Tx: 0x1234567890abcdef...

📝 Question Details (save these for revealing):
Q1: answer="TestAnswer1", salt="0x1234..."
Q2: answer="TestAnswer2", salt="0x5678..."
...

🎮 Game starts in 10 minutes!
```

---

## Automated Scheduling

### Option 1: Cron Job (Recommended)

Run daily at midnight to create next day's quizzes:

```bash
# crontab -e
0 0 * * * cd /path/to/cryptoquizzes_smart_contract && \
  CONTRACT_ADDRESS=0x... \
  npx hardhat run scripts/createDailyQuizzes.ts --network bsc >> /var/log/quiz-creation.log 2>&1
```

### Option 2: GitHub Actions

```yaml
# .github/workflows/create-quizzes.yml
name: Create Daily Quizzes

on:
  schedule:
    - cron: '0 0 * * *'  # Daily at midnight UTC

jobs:
  create-quizzes:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
      - run: npm install
      - run: |
          CONTRACT_ADDRESS=${{ secrets.CONTRACT_ADDRESS }} \
          npx hardhat run scripts/createDailyQuizzes.ts --network bsc
        env:
          PRIVATE_KEY: ${{ secrets.PRIVATE_KEY }}
```

---

## Question Management

### Backend Integration

The scripts can fetch questions from your backend API:

**Backend Endpoint Required:**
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
    },
    ...
  ]
}
```

If backend is unavailable, scripts will use mock questions.

### Manual Questions

Edit `scripts/createDailyQuizzes.ts` to provide custom questions:

```typescript
const customQuestions = [
  { answer: "Paris", salt: ethers.hexlify(ethers.randomBytes(32)) },
  { answer: "Ethereum", salt: ethers.hexlify(ethers.randomBytes(32)) },
  // ... 10 questions total
];
```

---

## Troubleshooting

### "CONTRACT_ADDRESS not set"
```bash
export CONTRACT_ADDRESS=0x...
# or
CONTRACT_ADDRESS=0x... npx hardhat run scripts/...
```

### "Insufficient funds"
Ensure deployer wallet has:
- Native token for gas (BNB, ETH, etc.)
- If creating many quizzes, keep extra gas buffer

### "Already passed" (skipping all quizzes)
Script only creates future quizzes. Run earlier in the day or adjust schedule.

### "Transaction failed"
Check:
- You have admin role: `contract.hasRole(QUIZ_ADMIN_ROLE, yourAddress)`
- Token address is correct for the network
- Entry fee meets minimum requirements

---

## Network Addresses

### BSC Mainnet
- USDT: `0x55d398326f99059fF775485246999027B3197955`
- USDC: `0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d`

### BSC Testnet
- USDT: `0x337610d27c682E347C9cD60BD4b3b107C9d34dDd`
- USDC: (deploy test token or use faucet)

### Base
- USDC: `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`

### Arbitrum
- USDT: `0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9`
- USDC: `0xaf88d065e77c8cC2239327C5EDb3A432268e5831`

---

## Security Notes

- 🔐 **Never commit private keys** to git
- 🔑 Use `.env` files (gitignored) for sensitive data
- ✅ Test on testnet first
- 📊 Monitor gas prices before mainnet deployment
- 🔄 Keep backup of question answers/salts for revealing

---

## Support

For issues or questions:
- Check contract events: `QuizCreated`, `Registered`
- Verify on block explorer
- Test with `DRY_RUN=true` first
