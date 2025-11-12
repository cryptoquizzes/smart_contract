/**
 * Update Fee Configuration Script
 * 
 * Sets the correct fee structure:
 * - Platform fee: 30% (3000 BPS)
 * - Winners pool: 70% (remaining after 30% platform fee)
 * - Max winners: Top 23% (2300 BPS)
 * - Referral rewards: 9% (900 BPS) - 30% of the 30% platform fee
 * - Referrer share: 100% of referral (300 BPS means 100% to referrer, 0% to referee)
 */

const { ethers } = require("hardhat");

// Contract address on Arbitrum Sepolia
const PROXY_ADDRESS = "0x133B5ba43Acc380dCD6F9981a2cd985871c8b9Dd";

// Fee configuration (in basis points, where 10000 = 100%)
const PLATFORM_FEE_BPS = 3000;      // 30% platform fee
const MAX_WINNERS_BPS = 2300;        // Top 23% are winners
const REFERRAL_BPS = 900;            // 9% for referrals (30% of 30%)
const REFERRER_SHARE_BPS = 900;      // 100% of referral goes to referrer (900/900)

async function main() {
  console.log("\n🔧 UPDATING FEE CONFIGURATION");
  console.log("=".repeat(60));
  
  const [admin] = await ethers.getSigners();
  console.log(`\n👤 Admin: ${admin.address}`);
  
  // Get contract instance
  const quiz = await ethers.getContractAt("CryptoQuizzes", PROXY_ADDRESS);
  
  console.log(`📋 Contract: ${PROXY_ADDRESS}`);
  
  // Read current settings
  console.log(`\n📊 Current Settings:`);
  const currentAdminRecipient = await quiz.adminRecipient();
  const currentAdminFeeBps = await quiz.adminFeeBps();
  const currentMaxWinnersBps = await quiz.maxWinnersBps();
  const currentReferralBps = await quiz.referralBps();
  const currentReferrerShareBps = await quiz.referrerShareBps();
  
  console.log(`   Platform Fee: ${currentAdminFeeBps} BPS (${Number(currentAdminFeeBps) / 100}%)`);
  console.log(`   Max Winners: ${currentMaxWinnersBps} BPS (Top ${Number(currentMaxWinnersBps) / 100}%)`);
  console.log(`   Referral: ${currentReferralBps} BPS (${Number(currentReferralBps) / 100}%)`);
  console.log(`   Referrer Share: ${currentReferrerShareBps} BPS`);
  console.log(`   Admin Recipient: ${currentAdminRecipient}`);
  
  // Update settings
  console.log(`\n🔄 Updating to New Settings:`);
  console.log(`   Platform Fee: ${PLATFORM_FEE_BPS} BPS (${PLATFORM_FEE_BPS / 100}%)`);
  console.log(`   Max Winners: ${MAX_WINNERS_BPS} BPS (Top ${MAX_WINNERS_BPS / 100}%)`);
  console.log(`   Referral: ${REFERRAL_BPS} BPS (${REFERRAL_BPS / 100}%)`);
  console.log(`   Referrer Share: ${REFERRER_SHARE_BPS} BPS (${REFERRER_SHARE_BPS / REFERRAL_BPS * 100}% of referral)`);
  
  // Step 1: Update admin fee (platform fee)
  console.log(`\n⏳ Step 1: Setting platform fee...`);
  const setFeeTx = await quiz.setAdminFee(currentAdminRecipient, PLATFORM_FEE_BPS);
  await setFeeTx.wait();
  console.log(`   ✅ Platform fee set to ${PLATFORM_FEE_BPS} BPS (30%)`);
  
  // Step 2: Update max winners (already at 23%, but set anyway for consistency)
  console.log(`\n⏳ Step 2: Setting max winners percentage...`);
  const setWinnersTx = await quiz.setMaxWinnersBps(MAX_WINNERS_BPS);
  await setWinnersTx.wait();
  console.log(`   ✅ Max winners set to ${MAX_WINNERS_BPS} BPS (Top 23%)`);
  
  // Step 3: Update referral config
  console.log(`\n⏳ Step 3: Setting referral configuration...`);
  const setReferralTx = await quiz.setReferralConfig(REFERRAL_BPS, REFERRER_SHARE_BPS);
  await setReferralTx.wait();
  console.log(`   ✅ Referral config set: ${REFERRAL_BPS} BPS total, ${REFERRER_SHARE_BPS} BPS to referrer`);
  
  // Verify new settings
  console.log(`\n✅ UPDATED SETTINGS VERIFIED:`);
  const newAdminFeeBps = await quiz.adminFeeBps();
  const newMaxWinnersBps = await quiz.maxWinnersBps();
  const newReferralBps = await quiz.referralBps();
  const newReferrerShareBps = await quiz.referrerShareBps();
  
  console.log(`   Platform Fee: ${newAdminFeeBps} BPS (${Number(newAdminFeeBps) / 100}%)`);
  console.log(`   Max Winners: ${newMaxWinnersBps} BPS (Top ${Number(newMaxWinnersBps) / 100}%)`);
  console.log(`   Referral: ${newReferralBps} BPS (${Number(newReferralBps) / 100}%)`);
  console.log(`   Referrer Share: ${newReferrerShareBps} BPS`);
  
  // Calculate distribution breakdown
  console.log(`\n📊 PRIZE POOL DISTRIBUTION (per 100 USDT entry):`);
  console.log(`   Winners (70%): 70 USDT`);
  console.log(`   Platform keeps (21%): 21 USDT`);
  console.log(`   Referral rewards (9%): 9 USDT`);
  console.log(`     └─ To referrer: 9 USDT (100%)`);
  console.log(`     └─ To referee: 0 USDT (0%)`);
  console.log(`   Total: 100 USDT ✅`);
  
  console.log(`\n✅ Fee configuration updated successfully! 🎉\n`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
