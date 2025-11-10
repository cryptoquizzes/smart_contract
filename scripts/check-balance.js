const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const balance = await hre.ethers.provider.getBalance(deployer.address);
  
  console.log("\n=== Deployer Wallet Info ===");
  console.log("Address:", deployer.address);
  console.log("Balance:", hre.ethers.formatEther(balance), "ETH");
  console.log("Network:", hre.network.name);
  
  const minRequired = hre.ethers.parseEther("0.1");
  if (balance < minRequired) {
    console.log("\n⚠️  WARNING: Balance is low!");
    console.log("Recommended: At least 0.1 ETH for deployment");
  } else {
    console.log("\n✅ Balance is sufficient for deployment");
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
