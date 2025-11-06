/* eslint-disable no-console */
const { ethers, upgrades } = require("hardhat");
require("dotenv").config();

async function main() {
  const proxyAddress = process.env.PROXY_ADDRESS;
  if (!proxyAddress) throw new Error("PROXY_ADDRESS missing in env");

  const CryptoQuizzesVNew = await ethers.getContractFactory("CryptoQuizzes");
  console.log("Upgrading proxy:", proxyAddress);
  const upgraded = await upgrades.upgradeProxy(proxyAddress, CryptoQuizzesVNew, {
    kind: "uups",
  });
  await upgraded.waitForDeployment();
  console.log("Upgraded implementation at proxy:", await upgraded.getAddress());
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
