/* eslint-disable no-console */
const { ethers, upgrades } = require("hardhat");
require("dotenv").config();

async function main() {
  const adminRecipient = process.env.FEE_RECIPIENT;
  const adminFeeBps = parseInt(process.env.PLATFORM_FEE_BPS || "3000", 10);
  if (!adminRecipient) throw new Error("FEE_RECIPIENT missing in env");
  if (adminFeeBps > 10000) throw new Error("PLATFORM_FEE_BPS too high (max 10000)");

  const [deployer] = await ethers.getSigners();
  console.log("Deployer:", deployer.address);

  const CryptoQuizzes = await ethers.getContractFactory("CryptoQuizzes");
  const proxy = await upgrades.deployProxy(CryptoQuizzes, [adminRecipient, adminFeeBps], {
    kind: "uups",
    unsafeAllow: ["constructor"],
  });
  await proxy.waitForDeployment();
  const proxyAddress = await proxy.getAddress();
  console.log("CryptoQuizzes proxy deployed at:", proxyAddress);

  // Optional: set accepted tokens from env
  const acceptedRaw = (process.env.ACCEPTED_TOKENS || "").trim();
  const minEntryRaw = (process.env.MIN_ENTRY || "").trim();
  if (acceptedRaw && minEntryRaw) {
    const tokens = acceptedRaw.split(",").map((x) => x.trim()).filter(Boolean);
    const mins = minEntryRaw
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => BigInt(x));
    if (tokens.length !== mins.length) {
      throw new Error("ACCEPTED_TOKENS and MIN_ENTRY lengths mismatch");
    }
    for (let i = 0; i < tokens.length; i++) {
      const tx = await proxy.setAcceptedToken(tokens[i], true, mins[i]);
      await tx.wait();
      console.log("Accepted token set:", tokens[i], "min:", mins[i].toString());
    }
  }

  console.log("Done.");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
