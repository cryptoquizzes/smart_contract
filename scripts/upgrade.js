/* eslint-disable no-console */
const { ethers, upgrades } = require("hardhat");
require("dotenv").config();

async function main() {
  const proxyAddress = process.env.PROXY_ADDRESS;
  if (!proxyAddress) throw new Error("PROXY_ADDRESS missing in env");

  const implementationName = process.env.NEW_IMPL || "CryptoQuizzes";
  const ImplementationFactory = await ethers.getContractFactory(implementationName);
  console.log(`Upgrading proxy ${proxyAddress} using implementation ${implementationName}`);
  const upgraded = await upgrades.upgradeProxy(proxyAddress, ImplementationFactory, {
    kind: "uups",
    unsafeAllow: ["constructor"],
  });
  await upgraded.waitForDeployment();
  console.log("Upgraded implementation at proxy:", await upgraded.getAddress());
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
