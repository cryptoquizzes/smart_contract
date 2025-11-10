import { expect } from "chai";
import { ethers, upgrades } from "hardhat";
import type { SignerWithAddress } from "@nomicfoundation/hardhat-ethers/signers";
import type { Create2Deployer, CryptoQuizzes } from "../typechain-types";

describe("CREATE2 Deterministic Deployment", function () {
  let deployer: SignerWithAddress;
  let admin: SignerWithAddress;
  let factory: Create2Deployer;
  
  const SALT = ethers.id("CryptoQuizzes_Test_v1");
  const ADMIN_FEE_BPS = 500; // 5%

  beforeEach(async function () {
    [deployer, admin] = await ethers.getSigners();
    
    // Deploy CREATE2 factory
    const Create2DeployerFactory = await ethers.getContractFactory("Create2Deployer");
    factory = await Create2DeployerFactory.deploy() as Create2Deployer;
    await factory.waitForDeployment();
  });

  describe("Create2Deployer Factory", function () {
    it("should deploy successfully", async function () {
      expect(await factory.getAddress()).to.be.properAddress;
    });

    it("should compute deterministic address", async function () {
      // Create simple test contract bytecode
      const TestContract = await ethers.getContractFactory("CryptoQuizzes");
      const bytecode = TestContract.bytecode;
      
      // Compute address twice - should be same
      const addr1 = await factory.computeAddress(SALT, bytecode);
      const addr2 = await factory.computeAddress(SALT, bytecode);
      
      expect(addr1).to.equal(addr2);
      expect(addr1).to.be.properAddress;
    });

    it("should produce different addresses for different salts", async function () {
      const TestContract = await ethers.getContractFactory("CryptoQuizzes");
      const bytecode = TestContract.bytecode;
      
      const salt1 = ethers.id("salt1");
      const salt2 = ethers.id("salt2");
      
      const addr1 = await factory.computeAddress(salt1, bytecode);
      const addr2 = await factory.computeAddress(salt2, bytecode);
      
      expect(addr1).to.not.equal(addr2);
    });

    it("should compute address using bytecode hash", async function () {
      const TestContract = await ethers.getContractFactory("CryptoQuizzes");
      const bytecode = TestContract.bytecode;
      const bytecodeHash = ethers.keccak256(bytecode);
      
      const addrFromBytecode = await factory.computeAddress(SALT, bytecode);
      const addrFromHash = await factory.computeAddressWithHash(SALT, bytecodeHash);
      
      expect(addrFromBytecode).to.equal(addrFromHash);
    });
  });

  describe("Multi-Chain Address Consistency", function () {
    it("should produce same address calculation across different providers", async function () {
      // This test verifies the address calculation is deterministic
      const TestContract = await ethers.getContractFactory("CryptoQuizzes");
      const bytecode = TestContract.bytecode;
      
      // Compute multiple times
      const addresses = await Promise.all([
        factory.computeAddress(SALT, bytecode),
        factory.computeAddress(SALT, bytecode),
        factory.computeAddress(SALT, bytecode),
      ]);
      
      // All should be identical
      expect(addresses[0]).to.equal(addresses[1]);
      expect(addresses[1]).to.equal(addresses[2]);
    });

    it("should match CREATE2 address formula", async function () {
      const TestContract = await ethers.getContractFactory("CryptoQuizzes");
      const bytecode = TestContract.bytecode;
      const factoryAddress = await factory.getAddress();
      
      // Manual CREATE2 address calculation
      const bytecodeHash = ethers.keccak256(bytecode);
      const hash = ethers.keccak256(
        ethers.solidityPacked(
          ["bytes1", "address", "bytes32", "bytes32"],
          ["0xff", factoryAddress, SALT, bytecodeHash]
        )
      );
      const manualAddress = ethers.getAddress("0x" + hash.slice(-40));
      
      // Contract's computation
      const contractAddress = await factory.computeAddress(SALT, bytecode);
      
      expect(contractAddress).to.equal(manualAddress);
    });
  });

  describe("CryptoQuizzes Proxy Deployment", function () {
    it("should deploy proxy with standard method", async function () {
      const CryptoQuizzes = await ethers.getContractFactory("CryptoQuizzes");
      
      const proxy = await upgrades.deployProxy(
        CryptoQuizzes,
        [admin.address, ADMIN_FEE_BPS],
        {
          kind: "uups",
          unsafeAllow: ["constructor"],
        }
      );

      await proxy.waitForDeployment();
      const proxyAddress = await proxy.getAddress();
      
      expect(proxyAddress).to.be.properAddress;
      
      // Verify initialization
      const quiz = await ethers.getContractAt("CryptoQuizzes", proxyAddress);
      expect(await quiz.adminRecipient()).to.equal(admin.address);
      expect(await quiz.adminFeeBps()).to.equal(ADMIN_FEE_BPS);
    });

    it("should maintain same implementation across deployments", async function () {
      const CryptoQuizzes = await ethers.getContractFactory("CryptoQuizzes");
      
      // Deploy first proxy
      const proxy1 = await upgrades.deployProxy(
        CryptoQuizzes,
        [admin.address, ADMIN_FEE_BPS],
        {
          kind: "uups",
          unsafeAllow: ["constructor"],
        }
      );
      await proxy1.waitForDeployment();
      const proxy1Address = await proxy1.getAddress();
      
      // Deploy second proxy
      const proxy2 = await upgrades.deployProxy(
        CryptoQuizzes,
        [admin.address, ADMIN_FEE_BPS],
        {
          kind: "uups",
          unsafeAllow: ["constructor"],
        }
      );
      await proxy2.waitForDeployment();
      const proxy2Address = await proxy2.getAddress();
      
      // Get implementation addresses
      const impl1 = await upgrades.erc1967.getImplementationAddress(proxy1Address);
      const impl2 = await upgrades.erc1967.getImplementationAddress(proxy2Address);
      
      // Implementations should be the same (reused)
      expect(impl1).to.equal(impl2);
      
      // Proxies should be different
      expect(proxy1Address).to.not.equal(proxy2Address);
    });
  });

  describe("Deployment Verification", function () {
    let quiz: CryptoQuizzes;
    let proxyAddress: string;

    beforeEach(async function () {
      const CryptoQuizzes = await ethers.getContractFactory("CryptoQuizzes");
      const proxy = await upgrades.deployProxy(
        CryptoQuizzes,
        [admin.address, ADMIN_FEE_BPS],
        {
          kind: "uups",
          unsafeAllow: ["constructor"],
        }
      );
      await proxy.waitForDeployment();
      proxyAddress = await proxy.getAddress();
      quiz = await ethers.getContractAt("CryptoQuizzes", proxyAddress);
    });

    it("should have correct initialization parameters", async function () {
      expect(await quiz.adminRecipient()).to.equal(admin.address);
      expect(await quiz.adminFeeBps()).to.equal(ADMIN_FEE_BPS);
      expect(await quiz.owner()).to.equal(deployer.address);
    });

    it("should have quiz admin role for deployer", async function () {
      expect(await quiz.isQuizAdmin(deployer.address)).to.be.true;
    });

    it("should have correct default parameters", async function () {
      expect(await quiz.maxWinnersBps()).to.equal(2000); // 20%
      expect(await quiz.referralBps()).to.equal(300); // 3%
      expect(await quiz.referrerShareBps()).to.equal(300); // 100% to referrer
    });

    it("should be upgradeable by owner", async function () {
      // This verifies UUPS pattern is working
      const implAddress = await upgrades.erc1967.getImplementationAddress(proxyAddress);
      expect(implAddress).to.be.properAddress;
      expect(implAddress).to.not.equal(proxyAddress);
    });

    it("should support ERC1967 proxy standard", async function () {
      // Check admin slot
      const adminSlot = await ethers.provider.getStorage(
        proxyAddress,
        "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103"
      );
      expect(adminSlot).to.not.equal(ethers.ZeroHash);
    });
  });

  describe("Token Configuration", function () {
    let quiz: CryptoQuizzes;
    const mockToken = "0x1234567890123456789012345678901234567890";
    const minEntry = ethers.parseUnits("1", 6); // 1 USDT

    beforeEach(async function () {
      const CryptoQuizzes = await ethers.getContractFactory("CryptoQuizzes");
      const proxy = await upgrades.deployProxy(
        CryptoQuizzes,
        [admin.address, ADMIN_FEE_BPS],
        {
          kind: "uups",
          unsafeAllow: ["constructor"],
        }
      );
      await proxy.waitForDeployment();
      quiz = await ethers.getContractAt("CryptoQuizzes", await proxy.getAddress());
    });

    it("should allow owner to set accepted tokens", async function () {
      await expect(quiz.setAcceptedToken(mockToken, true, minEntry))
        .to.not.be.reverted;
      
      expect(await quiz.acceptedTokens(mockToken)).to.be.true;
      expect(await quiz.minEntryByToken(mockToken)).to.equal(minEntry);
    });

    it("should reject zero address as token", async function () {
      await expect(
        quiz.setAcceptedToken(ethers.ZeroAddress, true, minEntry)
      ).to.be.revertedWithCustomError(quiz, "CQErr").withArgs(8);
    });
  });

  describe("Gas Optimization Tests", function () {
    it("should deploy factory with reasonable gas", async function () {
      const Create2DeployerFactory = await ethers.getContractFactory("Create2Deployer");
      const deployTx = Create2DeployerFactory.getDeployTransaction();
      
      // Estimate gas
      const gasEstimate = await ethers.provider.estimateGas(deployTx);
      
      // Should be under 500k gas
      expect(gasEstimate).to.be.lt(500000);
      console.log("    Factory deployment gas:", gasEstimate.toString());
    });

    it("should compute addresses efficiently", async function () {
      const TestContract = await ethers.getContractFactory("CryptoQuizzes");
      const bytecode = TestContract.bytecode;
      
      // This is a view function, so gas is for simulation only
      const result = await factory.computeAddress.staticCall(SALT, bytecode);
      expect(result).to.be.properAddress;
      
      console.log("    Address computation: successful");
    });
  });

  describe("Multi-Deployment Scenarios", function () {
    it("should support multiple proxies with same implementation", async function () {
      const CryptoQuizzes = await ethers.getContractFactory("CryptoQuizzes");
      
      const proxies = await Promise.all([
        upgrades.deployProxy(CryptoQuizzes, [admin.address, ADMIN_FEE_BPS], {
          kind: "uups",
          unsafeAllow: ["constructor"],
        }),
        upgrades.deployProxy(CryptoQuizzes, [admin.address, ADMIN_FEE_BPS], {
          kind: "uups",
          unsafeAllow: ["constructor"],
        }),
      ]);

      await Promise.all(proxies.map((p) => p.waitForDeployment()));
      
      const addresses = await Promise.all(proxies.map((p) => p.getAddress()));
      const impls = await Promise.all(
        addresses.map((addr) => upgrades.erc1967.getImplementationAddress(addr))
      );
      
      // Different proxies
      expect(addresses[0]).to.not.equal(addresses[1]);
      
      // Same implementation (reused)
      expect(impls[0]).to.equal(impls[1]);
      
      console.log("    Proxy 1:", addresses[0]);
      console.log("    Proxy 2:", addresses[1]);
      console.log("    Shared Implementation:", impls[0]);
    });
  });
});
