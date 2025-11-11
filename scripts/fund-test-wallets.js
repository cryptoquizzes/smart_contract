const { ethers } = require("hardhat");
const fs = require("fs");
const path = require("path");

const WALLETS_FILE = path.join(__dirname, "test-wallets.json");
const USDT_ADDRESS = "0x5976EFa5Bec250546093b30f122ef1F2e6B69d53";
const ETH_PER_WALLET = "0.005"; // ETH for gas
const USDT_PER_WALLET = "2"; // USDT per wallet

async function main() {
  console.log("\n💸 Funding Test Wallets");
  console.log("=".repeat(60));
  
  if (!fs.existsSync(WALLETS_FILE)) {
    console.log("❌ No wallets file found. Run orchestrated-test-reuse.js first!");
    return;
  }
  
  const [admin] = await ethers.getSigners();
  const data = JSON.parse(fs.readFileSync(WALLETS_FILE, "utf8"));
  
  const usdt = await ethers.getContractAt(
    ["function transfer(address,uint256) returns(bool)", "function balanceOf(address) view returns(uint256)"],
    USDT_ADDRESS
  );
  
  console.log(`\nAdmin: ${admin.address}`);
  console.log(`Wallets to fund: ${data.wallets.length}`);
  
  const ethAmount = ethers.parseEther(ETH_PER_WALLET);
  const usdtAmount = ethers.parseUnits(USDT_PER_WALLET, 6);
  
  for (let i = 0; i < data.wallets.length; i++) {
    const w = data.wallets[i];
    
    // Check balances
    const ethBalance = await ethers.provider.getBalance(w.address);
    const usdtBalance = await usdt.balanceOf(w.address);
    
    console.log(`\n${i + 1}. ${w.address.slice(0, 10)}... (${w.profile})`);
    console.log(`   ETH: ${ethers.formatEther(ethBalance)}`);
    console.log(`   USDT: ${ethers.formatUnits(usdtBalance, 6)}`);
    
    // Send ETH if needed
    if (ethBalance < ethAmount) {
      console.log(`   📤 Sending ${ETH_PER_WALLET} ETH...`);
      const ethTx = await admin.sendTransaction({
        to: w.address,
        value: ethAmount,
      });
      await ethTx.wait();
      console.log(`   ✅ ETH sent`);
    } else {
      console.log(`   ✅ ETH sufficient`);
    }
    
    // Send USDT if needed
    if (usdtBalance < usdtAmount) {
      console.log(`   📤 Sending ${USDT_PER_WALLET} USDT...`);
      const usdtTx = await usdt.transfer(w.address, usdtAmount);
      await usdtTx.wait();
      console.log(`   ✅ USDT sent`);
    } else {
      console.log(`   ✅ USDT sufficient`);
    }
  }
  
  console.log(`\n✅ All wallets funded!\n`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
