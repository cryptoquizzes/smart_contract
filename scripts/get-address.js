// Get address from private key
const { ethers } = require('hardhat');
require('dotenv').config();

async function main() {
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY || '');
  console.log(wallet.address);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
