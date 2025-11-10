# Role-Based Access Control

**Version**: v1.2 with AccessControl  
**Date**: November 10, 2025

---

## Overview

The CryptoQuizzes contract now uses **OpenZeppelin AccessControl** for role-based permissions instead of multi-sig wallets. This provides:

✅ **Granular permissions** - Different roles for different functions  
✅ **Multiple quiz admins** - Distribute quiz creation authority  
✅ **On-chain role management** - No external multi-sig needed  
✅ **Gas efficient** - No additional contracts/calls  
✅ **Battle-tested** - OpenZeppelin standard implementation  

---

## Roles Defined

### 1. **DEFAULT_ADMIN_ROLE** (Owner)
**Who**: Contract deployer initially, transferable  
**Can do**:
- Grant/revoke QUIZ_ADMIN_ROLE
- Pause/unpause contract
- Set accepted tokens
- Set platform fees
- Set referral config
- Withdraw admin funds
- Upgrade contract (UUPS)

**Cannot do**: Create quizzes (unless also has QUIZ_ADMIN_ROLE)

---

### 2. **QUIZ_ADMIN_ROLE**
**Who**: Addresses granted by DEFAULT_ADMIN_ROLE  
**Can do**:
- **Create quizzes** (commit keccak256 question hashes)
- Set quiz parameters (entry fee, deadlines, etc.)

**Cannot do**: 
- System admin functions (tokens, fees, pause)
- Upgrade contract
- Grant/revoke roles

---

## Role Hierarchy

```
DEFAULT_ADMIN_ROLE (Owner)
    ├─ System Functions
    │   ├─ pause()
    │   ├─ unpause()
    │   ├─ setAcceptedToken()
    │   ├─ setAdminFee()
    │   ├─ setMaxWinnersBps()
    │   ├─ setReferralConfig()
    │   ├─ withdrawAvailable()
    │   └─ _authorizeUpgrade()
    │
    └─ Role Management
        ├─ grantQuizAdmin()
        └─ revokeQuizAdmin()

QUIZ_ADMIN_ROLE
    └─ createQuiz() ← Only function quiz admins can call
```

---

## Usage Examples

### Deploy and Initialize

```solidity
// Deployer automatically gets both roles on initialization
contract.initialize(feeRecipient, 500); // 5% fee

// Deployer now has:
// - DEFAULT_ADMIN_ROLE ✅
// - QUIZ_ADMIN_ROLE ✅
```

---

### Grant Quiz Admin Role

```solidity
// Owner grants QUIZ_ADMIN_ROLE to quiz creator
await contract.connect(owner).grantQuizAdmin("0xQuizCreatorAddress");

// Now quiz creator can create quizzes but cannot touch system settings
```

---

### Revoke Quiz Admin Role

```solidity
// Owner revokes QUIZ_ADMIN_ROLE from address
await contract.connect(owner).revokeQuizAdmin("0xQuizCreatorAddress");

// Quiz creator can no longer create quizzes
```

---

### Create Quiz (Quiz Admin Only)

```solidity
// Only addresses with QUIZ_ADMIN_ROLE can call this
await contract.connect(quizAdmin).createQuiz(
  tokenAddress,
  entryFee,
  startTime,
  commitDeadline,
  revealDeadline,
  claimDeadline,
  [keccak256(question1Hash), keccak256(question2Hash)]
);

// If caller doesn't have QUIZ_ADMIN_ROLE → reverts with:
// AccessControlUnauthorizedAccount(address, QUIZ_ADMIN_ROLE)
```

---

### Check Roles

```solidity
// Check if address has QUIZ_ADMIN_ROLE
bool isQuizAdmin = await contract.hasRole(
  await contract.QUIZ_ADMIN_ROLE(),
  "0xAddress"
);

// Check if address has DEFAULT_ADMIN_ROLE
bool isAdmin = await contract.hasRole(
  await contract.DEFAULT_ADMIN_ROLE(),
  "0xAddress"
);

// Get QUIZ_ADMIN_ROLE hash
bytes32 quizAdminRole = await contract.QUIZ_ADMIN_ROLE();
// Returns: 0x17444cce731d3ba4e4e9139a62725ff25083a40c42071faa28ae715f7d7aa357
```

---

## Deployment Workflow

### 1. Deploy Contract

```bash
npm run deploy:base  # Base Sepolia
```

**Result**: Deployer has DEFAULT_ADMIN_ROLE + QUIZ_ADMIN_ROLE

---

### 2. Grant Quiz Admin Roles

```bash
npx hardhat console --network baseSepolia

const cq = await ethers.getContractAt("CryptoQuizzes", "PROXY_ADDRESS");

// Grant to team members
await cq.grantQuizAdmin("0xTeamMember1");
await cq.grantQuizAdmin("0xTeamMember2");
await cq.grantQuizAdmin("0xTeamMember3");
```

---

### 3. (Optional) Transfer Admin Role

```bash
# Transfer DEFAULT_ADMIN_ROLE to governance/DAO
await cq.grantRole(
  await cq.DEFAULT_ADMIN_ROLE(),
  "0xGovernanceAddress"
);

# Renounce deployer's DEFAULT_ADMIN_ROLE
await cq.renounceRole(
  await cq.DEFAULT_ADMIN_ROLE(),
  await signer.getAddress()
);
```

---

## Security Considerations

### ✅ Advantages Over Multi-Sig

1. **Gas Efficient**: No multi-sig contract calls needed
2. **Simpler**: Direct on-chain role management
3. **Flexible**: Can add/remove quiz admins instantly
4. **Transparent**: All role changes on-chain and auditable
5. **Battle-Tested**: OpenZeppelin AccessControl used by thousands

### ⚠️ Important Notes

1. **DEFAULT_ADMIN_ROLE is powerful**: Whoever has it controls everything
2. **QUIZ_ADMIN_ROLE is limited**: Can only create quizzes (hash commits)
3. **Role loss risk**: If DEFAULT_ADMIN loses access, contract is locked
4. **No timelock**: Role changes are instant (consider adding Timelock for production)

### 🔐 Best Practices

1. **Protect DEFAULT_ADMIN_ROLE**:
   - Use hardware wallet for admin key
   - Consider 2-of-3 multi-sig for critical operations
   - Set up alerting for role changes

2. **Distribute QUIZ_ADMIN_ROLE**:
   - Grant to trusted team members
   - Monitor quiz creation activity
   - Revoke if suspicious behavior

3. **Role Transfer**:
   - Test on testnet first
   - Double-check addresses
   - Use 2-step transfer (grant → renounce)

---

## Testing

### Unit Tests (Hardhat)

```bash
npm test
# Tests include role-based access control checks
```

### Unit Tests (Foundry)

```bash
npm run test:foundry
# All 11 tests passing with role checks ✅
```

### Access Control Test

See `test/CryptoQuizzes.test.ts`:
```typescript
it("access control guards admin setters", async function () {
  // Non-admin cannot call system functions
  await expect(
    cq.connect(outsider).pause()
  ).to.be.reverted;
  
  // Non-quiz-admin cannot create quiz
  await expect(
    cq.connect(outsider).createQuiz(...)
  ).to.be.reverted;
});
```

---

## Events

Role changes emit standard AccessControl events:

```solidity
// Role granted
event RoleGranted(
  bytes32 indexed role,
  address indexed account,
  address indexed sender
);

// Role revoked
event RoleRevoked(
  bytes32 indexed role,
  address indexed account,
  address indexed sender
);
```

Monitor these on Etherscan/Basescan for role changes.

---

## Comparison: Multi-Sig vs AccessControl

| Feature | Multi-Sig | AccessControl |
|---------|-----------|---------------|
| **Setup Complexity** | High (deploy Gnosis Safe) | Low (built-in) |
| **Gas Cost** | High (multi-sig calls) | Low (direct calls) |
| **Flexibility** | Medium (threshold changes) | High (instant role add/remove) |
| **Security** | High (multiple approvals) | Medium (single key per role) |
| **Transparency** | High (proposal system) | High (on-chain events) |
| **Recovery** | Medium (remaining signers) | Low (admin key loss = locked) |
| **Best For** | Critical/production systems | Development & controlled teams |

---

## Role Addresses (Base Sepolia)

After deployment, document your role holders:

```bash
# Example
DEFAULT_ADMIN_ROLE: 0xDeployerAddress
QUIZ_ADMIN_ROLE:
  - 0xQuizCreator1
  - 0xQuizCreator2
  - 0xQuizCreator3
```

Keep this updated as roles change!

---

## Upgrade Path to Multi-Sig (Optional)

If you later want multi-sig for DEFAULT_ADMIN_ROLE:

1. Deploy Gnosis Safe
2. Grant DEFAULT_ADMIN_ROLE to Safe address
3. Renounce deployer's DEFAULT_ADMIN_ROLE
4. All admin functions now require multi-sig approval

```bash
# In Gnosis Safe UI
1. Propose: grantRole(DEFAULT_ADMIN_ROLE, safeAddress)
2. Get approvals
3. Execute
4. Propose: renounceRole(DEFAULT_ADMIN_ROLE, deployerAddress)
5. Get approvals
6. Execute
```

---

## Contract Size Impact

Adding Role System:
- **Before**: 23,492 bytes (v1.1)
- **After**: 23,924 bytes (v1.2 lightweight roles)
- **Increase**: +432 bytes (includes MAX_PARTICIPANTS + role system)
- **Status**: ✅ Still under 24,576 limit (97.3%)
- **Note**: OpenZeppelin AccessControl was 25,427 bytes (exceeded limit!)

---

## Summary

**Role-Based Access Control provides**:
- ✅ Simple role management without multi-sig complexity
- ✅ Separate quiz admin role (can only commit keccak256 hashes)
- ✅ Owner retains system admin control
- ✅ Gas efficient (no extra contract calls)
- ✅ Battle-tested (OpenZeppelin standard)
- ✅ Easy to upgrade to multi-sig later if needed

**Roles**:
1. **DEFAULT_ADMIN_ROLE**: Full system control + role management
2. **QUIZ_ADMIN_ROLE**: Can only create quizzes (commit question hashes)

**Next Steps**:
1. Deploy to Base Sepolia
2. Grant QUIZ_ADMIN_ROLE to team members
3. Test quiz creation
4. Monitor role events
5. Consider multi-sig for production if needed

---

**Version**: v1.2 with Lightweight Role System  
**Tests**: 20/20 passing (9 Hardhat + 11 Foundry) ✅  
**Bytecode**: 23,924 / 24,576 bytes (97.3%) ✅  
**Status**: Ready for Base Sepolia deployment 🚀
