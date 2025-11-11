# 🎮 Orchestrated Testnet Simulation Guide

## Overview

This script simulates a COMPLETE game with 20 real players - exactly how it will work on mainnet!

### What it does:

1. ✅ Creates 20 test wallets with different skill levels
2. ✅ Distributes ETH (for gas) and USDT (for entry) to each
3. ✅ Creates a quiz with 10 crypto questions
4. ✅ All 20 wallets register and pay entry fee
5. ✅ Players commit answers (varying accuracy)
6. ✅ Players reveal answers
7. ✅ System calculates winners (top 20%)
8. ✅ Winners claim their USDT rewards
9. ✅ Shows complete results and leaderboard

---

## Prerequisites

### Admin Wallet Must Have:

- ✅ **~0.3 ETH** on Arbitrum Sepolia (for gas to distribute)
- ✅ **~100 Test USDT** (for distribution to players)

**Current Admin:** `0x3FF441B3542fd19aC0d9f5F919B2B2b18050e26a`

---

## Player Distribution

The script creates 20 wallets with realistic skill distribution:

| Profile | Count | Accuracy | Speed | Description |
|---------|-------|----------|-------|-------------|
| EXPERT | 2 (10%) | 100% | Fast | Gets all questions right |
| GOOD | 4 (20%) | 80% | Medium | Gets 8/10 correct |
| AVERAGE | 8 (40%) | 60% | Medium | Gets 6/10 correct |
| POOR | 4 (20%) | 40% | Slow | Gets 4/10 correct |
| RANDOM | 2 (10%) | 20% | Slow | Mostly guessing |

**Winners:** Top 20% = ~4 players (experts and top performers)

---

## Quiz Questions

10 Real crypto questions:

1. What is Bitcoin's max supply? → **21M**
2. Who created Ethereum? → **Vitalik**
3. What is a smart contract? → **Code**
4. What does DeFi stand for? → **Decentralized Finance**
5. What is gas? → **Transaction fee**
6. What is a wallet? → **Digital storage**
7. What is staking? → **Locking tokens**
8. What is a DAO? → **Org**
9. What is Layer 2? → **Scaling solution**
10. What is NFT? → **Non-fungible token**

---

## How to Run

### Step 1: Check Admin Balances

```bash
cd /Users/meshachishaya/cryptoquizzes_smart_contract

npx hardhat run scripts/check-balance.js --network arbitrumSepolia
```

**You need:**
- At least 0.3 ETH
- At least 100 USDT

### Step 2: Mint More Test USDT (if needed)

```bash
npx hardhat run scripts/mint-test-usdt.js --network arbitrumSepolia
```

This mints test USDT to your admin wallet.

### Step 3: Run the Orchestrated Test

```bash
npx hardhat run scripts/orchestrated-test.js --network arbitrumSepolia
```

---

## What You'll See

### Phase 1: Setup (30 seconds)
```
🎮 ORCHESTRATED TESTNET SIMULATION
====================================

👤 Admin: 0x3FF4...26a

📝 STEP 1: Creating 20 Test Wallets
   1. 0x123abc... (EXPERT)
   2. 0x456def... (EXPERT)
   3. 0x789ghi... (GOOD)
   ...

💸 STEP 2: Distributing Funds
   Sending 0.01 ETH + 5 USDT to each...
   ✅ 1/20 - 0x123abc...
   ✅ 2/20 - 0x456def...
   ...
```

### Phase 2: Quiz Creation (10 seconds)
```
📚 STEP 3: Creating Quiz
   Entry Fee: 1 USDT
   Questions: 10
   Start: 11:30:00 AM
   ✅ Quiz created! ID: 2
```

### Phase 3: Registration (1 minute)
```
🎫 STEP 4: Registering 20 Players
   ✅ 1/20 - 0x123abc... registered
   ✅ 2/20 - 0x456def... registered
   ...
   ✅ All registered! Prize pool: 20 USDT
```

### Phase 4: Game Play (6 minutes)
```
⏳ STEP 5: Waiting for Quiz Start...

🎯 STEP 6: Players Committing Answers
   ✅ 1/20 - 0x123abc... (10/10 correct, fast)
   ✅ 2/20 - 0x456def... (10/10 correct, fast)
   ✅ 3/20 - 0x789ghi... (8/10 correct, medium)
   ...

🔓 STEP 8: Players Revealing Answers
   ✅ 1/20 - 0x123abc... revealed (10/10)
   ✅ 2/20 - 0x456def... revealed (10/10)
   ...
```

### Phase 5: Results (30 seconds)
```
🏆 STEP 9: Finalizing Winners
   ✅ Quiz finalized!
   🎉 Winners: 4

📊 STEP 10: Final Results
====================================

🏅 LEADERBOARD:
   🏆 1. 0x123abc... - 10/10 (EXPERT)
   🏆 2. 0x456def... - 10/10 (EXPERT)
   🏆 3. 0x789ghi... - 9/10 (GOOD)
   🏆 4. 0xabcdef... - 8/10 (GOOD)
      5. 0x111222... - 8/10 (GOOD)
      6. 0x333444... - 7/10 (AVERAGE)
   ...

💰 STEP 11: Winners Claiming Rewards
   ✅ 1/4 - 0x123abc... claimed 4.75 USDT
   ✅ 2/4 - 0x456def... claimed 4.75 USDT
   ✅ 3/4 - 0x789ghi... claimed 4.75 USDT
   ✅ 4/4 - 0xabcdef... claimed 4.75 USDT

🎊 TEST COMPLETE - SUMMARY
====================================
   Total Players: 20
   Winners: 4 (20%)
   Prize Pool: 20 USDT
   Platform Fee: 1.00 USDT (5%)
   Distributed: 19.00 USDT (95%)

✅ Orchestrated test completed successfully!
   This is EXACTLY how it will work on mainnet! 🚀
```

---

## Timeline

Total test duration: **~8 minutes**

1. Setup wallets: 30 seconds
2. Distribute funds: 1 minute
3. Create quiz: 10 seconds
4. Register players: 1 minute
5. **Wait for quiz start: 1 minute**
6. Commit answers: 30 seconds
7. **Wait for commit deadline: 5 minutes**
8. Reveal answers: 30 seconds
9. Finalize and claim: 30 seconds

---

## Expected Costs

### ETH (Gas Fees):
- Create quiz: ~0.001 ETH
- Register 20 players: ~0.02 ETH
- Commit 20 answers: ~0.02 ETH
- Reveal 20 answers: ~0.02 ETH
- Finalize + claims: ~0.005 ETH
- **Total: ~0.07 ETH**

### USDT:
- Distribution to players: 100 USDT (5 per wallet)
- Entry fees collected: 20 USDT
- Platform fee (5%): 1 USDT
- Winners get: 19 USDT total (~4.75 each for 4 winners)

---

## Verification

After the test, you can verify on Arbiscan:

### Contract Activity
```
https://sepolia.arbiscan.io/address/0x133B5ba43Acc380dCD6F9981a2cd985871c8b9Dd
```

### Check:
- ✅ 20 registration transactions
- ✅ 20 commit transactions
- ✅ 20 reveal transactions
- ✅ 4 claim transactions
- ✅ Winners received USDT

---

## Troubleshooting

### "insufficient funds" error
**Solution:** Get more testnet ETH
```bash
# Faucet
https://faucet.quicknode.com/arbitrum/sepolia
```

### "Not enough USDT" error
**Solution:** Mint more test USDT
```bash
npx hardhat run scripts/mint-test-usdt.js --network arbitrumSepolia
```

### "Quiz already started" error
**Solution:** Script auto-waits for quiz start. Don't interrupt it.

### "nonce too high" error
**Solution:** Reset
```bash
npx hardhat clean
rm -rf cache artifacts
```

---

## What This Proves

### ✅ Smart Contract Works Perfectly:
- Multiple players can register
- Commits are properly hashed
- Reveals verify correctly
- Winners are calculated accurately
- Rewards distribute properly

### ✅ Game Mechanics Work:
- Time-based phases
- Answer validation
- Tie-breaking (by reveal order)
- Top 20% winner selection

### ✅ Economics Work:
- Entry fee collection
- Platform fee (5%)
- Prize distribution (95%)
- Fair reward calculation

### ✅ Mainnet Ready:
- Same code on mainnet
- Same flow
- Same results
- Just with real USDT/USDC!

---

## Next Steps After Test

1. ✅ Review the leaderboard
2. ✅ Check transactions on Arbiscan
3. ✅ Verify winner rewards
4. ✅ Confirm platform fee collection

If everything looks good:
1. Deploy to mainnet (BSC, Base, Arbitrum)
2. Use real USDT/USDC
3. Go live! 🚀

---

## Advanced: Custom Test

You can modify the script to test different scenarios:

### More/Fewer Players
```javascript
const NUM_PLAYERS = 50; // Test with 50 players
```

### Different Entry Fee
```javascript
const ENTRY_FEE = "5"; // 5 USDT entry
```

### Custom Questions
```javascript
const QUESTIONS = [
  { question: "Your question?", correctAnswer: 0, options: [...] },
  // Add more...
];
```

---

**Ready to run the full simulation!** 🎮

This will show you EXACTLY how the game works with real players! 🚀
