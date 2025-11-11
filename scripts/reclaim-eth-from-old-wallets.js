/**
 * RECLAIM ETH FROM OLD TEST WALLETS
 * 
 * Finds test wallet addresses from previous test runs and sends
 * all remaining ETH back to admin wallet to avoid waste.
 * 
 * Testnet ETH is scarce - be economical!
 */

const { ethers } = require("hardhat");
const fs = require("fs");
const path = require("path");

// These are wallet addresses from previous test runs (found in logs)
const OLD_WALLETS_FROM_LOGS = [
  // From run 1 (7 wallets funded)
  "0x160F34aA",
  "0x05D023F0",
  "0x00d0046b",
  "0xbD210827",
  "0x6966944F",
  "0x54a2bE00",
  "0xb330F4c2",
  // From run 2 (started but incomplete)
  "0x8c1E4Ac6",
  "0x16eaeBCd",
  "0x6e0E9966",
  "0xfA20197a",
  "0x75d7CF2d",
  "0x426bEbCE",
  "0xbab0f45F",
  "0xabA4AD16",
  "0x8e17cc36",
  "0xB5970F3A",
  // From run 3 (10 wallets funded)
  "0x93370F3f",
  "0x3aDe0f4f",
  "0x4dC2D1b4",
  "0x8c90390D",
  "0x1035b492",
  "0x0D869cE3",
  "0x21D9C52a",
  "0x0a371591",
  "0x24C6F335",
  "0xfaE6a16C",
  // From run 4 (partial)
  "0xD7e19E27",
  "0xD007ACAA",
  "0x2CFD9d02",
  "0xeCD60687",
  "0xCADEb741",
  "0x9002748F",
  "0x4B435B9d",
  "0x740eF272",
  "0xC6DDA208",
  "0xbadD1538",
];

async function scanForTestWallets() {
  console.log("\n🔍 Scanning for Test Wallet Addresses");
  console.log("=".repeat(60));
  
  const addresses = [];
  
  // Check log files for wallet addresses
  const logFiles = ['test-output.log', 'test-complete.log'];
  
  for (const logFile of logFiles) {
    const logPath = path.join(__dirname, '..', logFile);
    if (fs.existsSync(logPath)) {
      console.log(`\n📄 Scanning ${logFile}...`);
      const content = fs.readFileSync(logPath, 'utf8');
      
      // Find addresses in format: 0xABCDEF...
      const regex = /0x[a-fA-F0-9]{8,10}\.\.\./g;
      const matches = content.match(regex);
      
      if (matches) {
        matches.forEach(match => {
          const prefix = match.replace('...', '');
          if (!addresses.includes(prefix) && prefix.length >= 10) {
            addresses.push(prefix);
          }
        });
      }
    }
  }
  
  console.log(`\n   Found ${addresses.length} potential wallet address prefixes`);
  return addresses;
}

async function main() {
  console.log("\n💰 RECLAIMING ETH FROM OLD TEST WALLETS");
  console.log("=".repeat(60));
  console.log("Testnet ETH is scarce - let's reclaim it!\n");
  
  const [admin] = await ethers.getSigners();
  console.log(`👤 Admin/Deployer: ${admin.address}`);
  
  // Get initial admin balance
  const initialBalance = await ethers.provider.getBalance(admin.address);
  console.log(`💎 Current Balance: ${ethers.formatEther(initialBalance)} ETH`);
  
  // Scan for addresses
  const addressPrefixes = await scanForTestWallets();
  
  console.log(`\n\n🔍 Searching blockchain for matching addresses...`);
  console.log("-".repeat(60));
  
  let totalReclaimed = 0n;
  let walletsReclaimed = 0;
  const provider = ethers.provider;
  
  // Check recent blocks for transactions from these addresses
  const currentBlock = await provider.getBlockNumber();
  const blocksToScan = 10000; // Scan last 10k blocks
  
  console.log(`\nScanning blocks ${currentBlock - blocksToScan} to ${currentBlock}...`);
  console.log(`(This may take a minute...)\n`);
  
  const foundAddresses = new Set();
  
  // Sample every 100th block to speed up
  for (let i = currentBlock; i > currentBlock - blocksToScan; i -= 100) {
    try {
      const block = await provider.getBlock(i, true);
      if (block && block.transactions) {
        for (const tx of block.transactions) {
          if (typeof tx === 'object' && tx.from) {
            const from = tx.from.toLowerCase();
            // Check if this matches any of our prefixes
            for (const prefix of addressPrefixes) {
              if (from.startsWith(prefix.toLowerCase())) {
                foundAddresses.add(tx.from);
              }
            }
          }
        }
      }
    } catch (e) {
      // Skip blocks that fail
    }
    
    if (i % 1000 === 0) {
      process.stdout.write(`\r   Scanned to block ${i}...`);
    }
  }
  
  console.log(`\n\n✅ Found ${foundAddresses.size} matching wallet addresses!\n`);
  
  // Now check balances and reclaim ETH
  console.log("💸 Reclaiming ETH from wallets...");
  console.log("-".repeat(60));
  
  for (const address of foundAddresses) {
    const balance = await provider.getBalance(address);
    
    if (balance > 0n) {
      console.log(`\n📍 ${address.slice(0, 10)}...`);
      console.log(`   Balance: ${ethers.formatEther(balance)} ETH`);
      
      // Note: We can't reclaim ETH without the private key
      // This script can only IDENTIFY wallets with ETH remaining
      console.log(`   ⚠️  Cannot reclaim - no private key`);
      console.log(`   💡 This wallet should be avoided in future tests`);
      
      walletsReclaimed++;
      totalReclaimed += balance;
    }
  }
  
  console.log(`\n\n📊 SUMMARY`);
  console.log("=".repeat(60));
  console.log(`   Wallets with ETH: ${walletsReclaimed}`);
  console.log(`   Total ETH found: ${ethers.formatEther(totalReclaimed)} ETH`);
  console.log(`   Status: ⚠️  Cannot reclaim without private keys`);
  
  console.log(`\n💡 SOLUTION:`);
  console.log("   ✅ Now using saved wallets (test-wallets.json)");
  console.log("   ✅ Future tests will reuse same wallets");
  console.log("   ✅ No more ETH waste!");
  
  // Check if we have test-wallets.json with private keys
  const walletsFile = path.join(__dirname, 'test-wallets.json');
  if (fs.existsSync(walletsFile)) {
    console.log(`\n\n🔐 Checking saved wallets for reclaimable ETH...`);
    console.log("-".repeat(60));
    
    const data = JSON.parse(fs.readFileSync(walletsFile, 'utf8'));
    let savedWalletsTotal = 0n;
    
    for (let i = 0; i < data.wallets.length; i++) {
      const w = data.wallets[i];
      const wallet = new ethers.Wallet(w.privateKey, provider);
      const balance = await provider.getBalance(wallet.address);
      
      if (balance > 21000n * 100000000n) { // Has more than gas cost
        console.log(`\n${i + 1}. ${wallet.address.slice(0, 10)}... (${w.profile})`);
        console.log(`   Balance: ${ethers.formatEther(balance)} ETH`);
        console.log(`   🔄 Transferring back to admin...`);
        
        try {
          // Calculate amount to send (leave a tiny bit for gas)
          const gasLimit = 21000n;
          const gasPrice = (await provider.getFeeData()).gasPrice || 100000000n;
          const gasCost = gasLimit * gasPrice;
          const amountToSend = balance - gasCost;
          
          if (amountToSend > 0n) {
            const tx = await wallet.sendTransaction({
              to: admin.address,
              value: amountToSend,
              gasLimit,
            });
            await tx.wait();
            
            console.log(`   ✅ Reclaimed ${ethers.formatEther(amountToSend)} ETH`);
            savedWalletsTotal += amountToSend;
          }
        } catch (error) {
          console.log(`   ❌ Failed: ${error.message}`);
        }
      }
    }
    
    if (savedWalletsTotal > 0n) {
      console.log(`\n\n🎉 SUCCESS!`);
      console.log("=".repeat(60));
      console.log(`   Reclaimed: ${ethers.formatEther(savedWalletsTotal)} ETH`);
      
      const finalBalance = await provider.getBalance(admin.address);
      console.log(`   New admin balance: ${ethers.formatEther(finalBalance)} ETH`);
      console.log(`   Gained: ${ethers.formatEther(finalBalance - initialBalance)} ETH`);
    } else {
      console.log(`\n   ℹ️  Saved wallets have minimal ETH (already used)`);
    }
  }
  
  console.log(`\n✅ ETH reclaim process complete!\n`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
