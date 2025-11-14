import { expect } from "chai";
import "@openzeppelin/hardhat-upgrades";
import hre from "hardhat";
import { loadFixture, time } from "@nomicfoundation/hardhat-network-helpers";

const { ethers, upgrades } = hre;

const toBN = (n: string | number | bigint) => BigInt(n);
const abiCoder = new ethers.AbiCoder();
const randomSalt = () => ethers.hexlify(ethers.randomBytes(32));
const REFERRAL_EXPIRE_DELAY = 30n * 24n * 60n * 60n;

function questionCommit(answer: string, salt: string) {
  return ethers.keccak256(ethers.solidityPacked(["string", "bytes32"], [answer, salt]));
}

function answersCommitment(answers: string[], salt: string) {
  return ethers.keccak256(abiCoder.encode(["string[]", "bytes32"], [answers, salt]));
}

function buildQuestionSet(answers: string[]) {
  const salts = answers.map(() => randomSalt());
  const commits = answers.map((ans, idx) => questionCommit(ans, salts[idx]));
  return { answers, salts, commits };
}

async function expectRevertCode(promise: Promise<any>, contract: any, code: number) {
  await expect(promise).to.be.revertedWithCustomError(contract, "CQErr").withArgs(code);
}

async function signPermitToken(
  signer: any,
  token: any,
  owner: string,
  spender: string,
  value: bigint,
  deadline: bigint
) {
  const name = await token.name();
  const version = "1";
  const chainId = (await ethers.provider.getNetwork()).chainId;
  const verifyingContract = await token.getAddress();
  const nonce = await token.nonces(owner);

  const domain = { name, version, chainId, verifyingContract };
  const types = {
    Permit: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
      { name: "value", type: "uint256" },
      { name: "nonce", type: "uint256" },
      { name: "deadline", type: "uint256" },
    ],
  } as const;
  const message = { owner, spender, value, nonce, deadline };

  const signature = await signer.signTypedData(domain, types as any, message as any);
  const sig = ethers.Signature.from(signature);
  return { v: sig.v, r: sig.r, s: sig.s };
}

describe("CryptoQuizzes", function () {
  async function deployFixture() {
    const [owner, creator, alice, bob, carol, outsider, feeSink] = await ethers.getSigners();

    const CryptoQuizzes = await ethers.getContractFactory("CryptoQuizzes");
    const proxy = await upgrades.deployProxy(CryptoQuizzes, [feeSink.address, 3000], {
      kind: "uups",
      unsafeAllow: ["constructor"],
    });
    await proxy.waitForDeployment();
    const cq: any = proxy;

    const TestERC20 = await ethers.getContractFactory("TestERC20");
    const usdc: any = await TestERC20.deploy("USD Coin", "USDC", 6);
    await usdc.waitForDeployment();

    const TestERC20Permit = await ethers.getContractFactory("TestERC20Permit");
    const dai: any = await TestERC20Permit.deploy("DAI Stablecoin", "DAI", 18);
    await dai.waitForDeployment();

    const FeeTok = await ethers.getContractFactory("TestERC20FeeOnTransfer");
    const feeTok: any = await FeeTok.deploy("FEE", "FEE", 18, 100, feeSink.address);
    await feeTok.waitForDeployment();

    const mintUSDC = toBN(1_000_000_000n);
    const mintDAI = toBN(1_000_000_000_000_000_000n);
    for (const signer of [owner, creator, alice, bob, carol, outsider, feeSink]) {
      await usdc.mint(signer.address, mintUSDC);
      await dai.mint(signer.address, mintDAI * 1000n);
    }
    await feeTok.mint(alice.address, mintDAI * 1000n);

    await cq.connect(owner).setAcceptedToken(await usdc.getAddress(), true, 1_000_000n);
    await cq.connect(owner).setAcceptedToken(await dai.getAddress(), true, 1_000_000_000_000_000_000n);

    // Grant QUIZ_ADMIN_ROLE to creator and alice for testing
    await cq.connect(owner).grantQuizAdmin(creator.address);
    await cq.connect(owner).grantQuizAdmin(alice.address);

    return { cq, owner, creator, alice, bob, carol, outsider, feeSink, usdc, dai, feeTok };
  }

  async function createQuiz(
    cq: any,
    creator: any,
    token: string,
    entryFee: bigint,
    timings: { start: bigint; commit: bigint; reveal: bigint; claim: bigint },
    questionSet: { answers: string[]; salts: string[]; commits: string[] }
  ) {
    await cq
      .connect(creator)
      .createQuiz(token, entryFee, timings.start, timings.commit, timings.reveal, timings.claim, questionSet.commits);
    return { quizId: await cq.quizCount(), questionSet };
  }

  async function registerMany(cq: any, quizId: bigint, players: any[], token: any, entryFee: bigint) {
    for (const signer of players) {
      await token.connect(signer).approve(await cq.getAddress(), entryFee);
      await cq.connect(signer).register(quizId);
    }
  }

  async function setupReferralScenario(context: Awaited<ReturnType<typeof deployFixture>>) {
    const { cq, owner, creator, alice, bob, carol, outsider, feeSink, usdc } = context;
    await cq.connect(owner).setReferralConfig(300, 300);

    const now = BigInt(await time.latest());
    const base = now + 500n;
    const timings = {
      start: base,
      commit: base + 40n,
      reveal: base + 80n,
      claim: base + 160n,
    };
    const questionSet = buildQuestionSet(["truth"]);
    const entryFee = 1_000_000n;
    const { quizId } = await createQuiz(cq, creator, await usdc.getAddress(), entryFee, timings, questionSet);

    await usdc.connect(alice).approve(await cq.getAddress(), entryFee);
    await cq.connect(alice).register(quizId);
    await usdc.connect(bob).approve(await cq.getAddress(), entryFee);
    await cq.connect(bob).registerWithReferrer(quizId, alice.address);
    await registerMany(cq, quizId, [carol, outsider, feeSink], usdc, entryFee);

    await time.increaseTo(timings.start + 1n);
    const salts = [randomSalt(), randomSalt()];
    await cq.connect(alice).commitAnswer(quizId, answersCommitment(["truth"], salts[0]));
    await cq.connect(bob).commitAnswer(quizId, answersCommitment(["wrong"], salts[1]));

    await time.increaseTo(timings.commit + 1n);
    await cq.connect(creator).revealSolution(quizId, questionSet.answers, questionSet.salts);
    await cq.connect(alice).revealAnswer(quizId, ["truth"], salts[0]);
    await cq.connect(bob).revealAnswer(quizId, ["wrong"], salts[1]);

    await time.increaseTo(timings.reveal + 1n);
    await cq.finalizeWinners(quizId);
    await time.increaseTo(timings.claim + 1n);

    const referralUnits = (entryFee * 300n) / 10000n; // referral config is 3%

    return { ...context, quizId, entryFee, referralUnits, timings };
  }

  it("rewards top scorers by accuracy then reveal order", async function () {
    const { cq, owner, creator, alice, bob, carol, outsider, feeSink, usdc } = await loadFixture(deployFixture);

    await cq.connect(owner).setMaxWinnersBps(5000); // 50%

    const now = BigInt(await time.latest());
    const base = now + 500n;
    const timings = {
      start: base,
      commit: base + 60n,
      reveal: base + 120n,
      claim: base + 200n,
    };

    const questionSet = buildQuestionSet(["a", "b"]);
    const entryFee = 1_000_000n;
    const { quizId } = await createQuiz(cq, creator, await usdc.getAddress(), entryFee, timings, questionSet);

    await registerMany(cq, quizId, [alice, bob, carol, outsider, feeSink], usdc, entryFee);
    await time.increaseTo(timings.start + 1n);

    const salts = [randomSalt(), randomSalt(), randomSalt(), randomSalt()];
    await cq.connect(alice).commitAnswer(quizId, answersCommitment(["a", "b"], salts[0]));
    await cq.connect(bob).commitAnswer(quizId, answersCommitment(["a", "b"], salts[1]));
    await cq.connect(carol).commitAnswer(quizId, answersCommitment(["a", "x"], salts[2]));
    await cq.connect(outsider).commitAnswer(quizId, answersCommitment(["x", "x"], salts[3]));

    await time.increaseTo(timings.commit + 1n);
    await cq.connect(creator).revealSolution(quizId, questionSet.answers, questionSet.salts);

    await cq.connect(alice).revealAnswer(quizId, ["a", "b"], salts[0]);
    await time.increase(5);
    await cq.connect(bob).revealAnswer(quizId, ["a", "b"], salts[1]);
    await cq.connect(carol).revealAnswer(quizId, ["a", "x"], salts[2]);
    await cq.connect(outsider).revealAnswer(quizId, ["x", "x"], salts[3]);

    await time.increaseTo(timings.reveal + 1n);
    await expect(cq.finalizeWinners(quizId)).to.emit(cq, "WinnersFinalized").withArgs(quizId, 2);

    expect(await cq.isWinner(quizId, alice.address)).to.equal(true);
    expect(await cq.isWinner(quizId, bob.address)).to.equal(true);
    expect(await cq.isWinner(quizId, carol.address)).to.equal(false);

    await time.increaseTo(timings.reveal + 20n);
    await expectRevertCode(cq.connect(carol).claim(quizId, await usdc.getAddress(), ethers.ZeroAddress), cq, 27);

    const feeBefore = await usdc.balanceOf(feeSink.address);
    await cq.connect(alice).claim(quizId, await usdc.getAddress(), ethers.ZeroAddress);
    await cq.connect(bob).claim(quizId, await usdc.getAddress(), ethers.ZeroAddress);
    const feeAfter = await usdc.balanceOf(feeSink.address);
    expect(feeAfter).to.be.gt(feeBefore);
  });

  it("auto finalizes winners when a claim is made", async function () {
    const { cq, owner, creator, alice, bob, carol, outsider, feeSink, usdc } = await loadFixture(deployFixture);
    await cq.connect(owner).setMaxWinnersBps(2000);

    const base = BigInt(await time.latest()) + 500n;
    const timings = {
      start: base,
      commit: base + 50n,
      reveal: base + 120n,
      claim: base + 200n,
    };
    const questionSet = buildQuestionSet(["fast"]);
    const entryFee = 1_000_000n;
    const { quizId } = await createQuiz(cq, creator, await usdc.getAddress(), entryFee, timings, questionSet);

    await registerMany(cq, quizId, [alice, bob, carol, outsider, feeSink], usdc, entryFee);
    await time.increaseTo(timings.start + 1n);

    const salts = [randomSalt(), randomSalt()];
    await cq.connect(alice).commitAnswer(quizId, answersCommitment(["fast"], salts[0]));
    await cq.connect(bob).commitAnswer(quizId, answersCommitment(["slow"], salts[1]));

    await time.increaseTo(timings.commit + 1n);
    await cq.connect(creator).revealSolution(quizId, questionSet.answers, questionSet.salts);
    await cq.connect(alice).revealAnswer(quizId, ["fast"], salts[0]);
    await cq.connect(bob).revealAnswer(quizId, ["slow"], salts[1]);

    await time.increaseTo(timings.reveal + 1n);

    const usdcAddr = await usdc.getAddress();
    await expect(cq.connect(alice).claim(quizId, usdcAddr, ethers.ZeroAddress))
      .to.emit(cq, "WinnersFinalized")
      .withArgs(quizId, 1);
  });

  it("breaks ties by reveal order when scores match", async function () {
    const { cq, owner, creator, alice, bob, carol, outsider, feeSink, usdc } = await loadFixture(deployFixture);
    await cq.connect(owner).setMaxWinnersBps(5000);

    const now = BigInt(await time.latest());
    const base = now + 500n;
    const timings = {
      start: base,
      commit: base + 40n,
      reveal: base + 80n,
      claim: base + 160n,
    };
    const questionSet = buildQuestionSet(["alpha"]);
    const entryFee = 1_000_000n;
    const { quizId } = await createQuiz(cq, creator, await usdc.getAddress(), entryFee, timings, questionSet);

    await registerMany(cq, quizId, [alice, bob, carol, outsider, feeSink], usdc, entryFee);
    await time.increaseTo(timings.start + 1n);

    const salts = [randomSalt(), randomSalt(), randomSalt(), randomSalt()];
    for (const [idx, signer] of [alice, bob, carol, outsider].entries()) {
      await cq.connect(signer).commitAnswer(quizId, answersCommitment(["alpha"], salts[idx]));
    }

    await time.increaseTo(timings.commit + 1n);
    await cq.connect(creator).revealSolution(quizId, questionSet.answers, questionSet.salts);

    await cq.connect(alice).revealAnswer(quizId, ["alpha"], salts[0]);
    await time.increase(1);
    await cq.connect(bob).revealAnswer(quizId, ["alpha"], salts[1]);
    await time.increase(1);
    await cq.connect(carol).revealAnswer(quizId, ["alpha"], salts[2]);
    await cq.connect(outsider).revealAnswer(quizId, ["alpha"], salts[3]);

    await time.increaseTo(timings.reveal + 1n);
    await cq.finalizeWinners(quizId);

    expect(await cq.isWinner(quizId, alice.address)).to.equal(true);
    expect(await cq.isWinner(quizId, bob.address)).to.equal(true);
    expect(await cq.isWinner(quizId, carol.address)).to.equal(false);
  });

  it("keeps referral rewards reserved until claim", async function () {
    const { cq, owner, creator, alice, bob, carol, outsider, feeSink, usdc } = await loadFixture(deployFixture);

    await cq.connect(owner).setReferralConfig(300, 300);

    const now = BigInt(await time.latest());
    const base = now + 500n;
    const timings = {
      start: base,
      commit: base + 50n,
      reveal: base + 100n,
      claim: base + 200n,
    };
    const questionSet = buildQuestionSet(["truth"]);
    const entryFee = 1_000_000n;
    const { quizId } = await createQuiz(cq, creator, await usdc.getAddress(), entryFee, timings, questionSet);

    await usdc.connect(alice).approve(await cq.getAddress(), entryFee);
    await cq.connect(alice).register(quizId);
    await usdc.connect(bob).approve(await cq.getAddress(), entryFee);
    await cq.connect(bob).registerWithReferrer(quizId, alice.address);
    await registerMany(cq, quizId, [carol, outsider, feeSink], usdc, entryFee);

    await time.increaseTo(timings.start + 1n);
    await cq.connect(alice).commitAnswer(quizId, answersCommitment(["truth"], randomSalt()));
    await cq.connect(bob).commitAnswer(quizId, answersCommitment(["wrong"], randomSalt()));

    await expectRevertCode(cq.connect(owner).withdrawAvailable(quizId, ethers.ZeroAddress), cq, 6);

    await time.increaseTo(timings.commit + 1n);
    await cq.connect(creator).revealSolution(quizId, questionSet.answers, questionSet.salts);

    await time.increaseTo(timings.reveal + 1n);
    await cq.finalizeWinners(quizId);
    await time.increaseTo(timings.claim + 1n);

    const referralHoldback = (entryFee * 300n) / 10000n;
    await cq.connect(owner).withdrawAvailable(quizId, ethers.ZeroAddress);
    const poolInfo = await cq.poolBalanceOf(quizId, await usdc.getAddress());
    expect(poolInfo[1]).to.equal(referralHoldback);

    await expectRevertCode(cq.connect(owner).withdrawAvailable(quizId, ethers.ZeroAddress), cq, 35);

    await cq.connect(alice).claimReferralRewards([quizId], await usdc.getAddress(), ethers.ZeroAddress);
    await expectRevertCode(cq.connect(owner).withdrawAvailable(quizId, ethers.ZeroAddress), cq, 35);
  });

  it("expires stale referral rewards and unlocks sweep", async function () {
    const setup = await loadFixture(deployFixture);
    const { cq, creator, outsider } = setup;
    const { quizId, referralUnits } = await setupReferralScenario(setup);

    await expectRevertCode(cq.connect(creator).sweepUnclaimed(quizId, creator.address), cq, 34);

    await time.increase(REFERRAL_EXPIRE_DELAY + 5n);

    await expect(cq.connect(outsider).expireReferralRewards(quizId))
      .to.emit(cq, "ReferralRewardsExpired")
      .withArgs(quizId, referralUnits, outsider.address);

    expect(await cq.referralExpired(quizId)).to.equal(true);
    expect(await cq.referralFundedByQuiz(quizId)).to.equal(0n);

    await expect(cq.connect(creator).sweepUnclaimed(quizId, creator.address)).to.emit(cq, "FundsSwept");
  });

  it("blocks referral claims after rewards expire", async function () {
    const setup = await loadFixture(deployFixture);
    const { cq, outsider, alice, usdc } = setup;
    const { quizId } = await setupReferralScenario(setup);

    await time.increase(REFERRAL_EXPIRE_DELAY + 5n);
    await cq.connect(outsider).expireReferralRewards(quizId);

    await expectRevertCode(
      cq.connect(alice).claimReferralRewards([quizId], await usdc.getAddress(), alice.address),
      cq,
      50
    );
    await expectRevertCode(cq.connect(alice).claimReferralRewardsAuto([quizId], alice.address), cq, 50);
  });

  it("supports multi-token entry and claimAuto", async function () {
    const { cq, creator, alice, bob, carol, outsider, feeSink, usdc, dai } = await loadFixture(deployFixture);

    const now = BigInt(await time.latest());
    const base = now + 500n;
    const timings = {
      start: base,
      commit: base + 50n,
      reveal: base + 110n,
      claim: base + 180n,
    };
    const questionSet = buildQuestionSet(["multi"]);
    const entryFee = 1_000_000n;
    const { quizId } = await createQuiz(cq, creator, await usdc.getAddress(), entryFee, timings, questionSet);

    await usdc.connect(alice).approve(await cq.getAddress(), entryFee);
    await cq.connect(alice).register(quizId);

    const daiAmount = entryFee * 10n ** 12n;
    await dai.connect(bob).approve(await cq.getAddress(), daiAmount);
    await cq.connect(bob).registerWithToken(quizId, await dai.getAddress());
    await registerMany(cq, quizId, [carol, outsider, feeSink], usdc, entryFee);

    await time.increaseTo(timings.start + 1n);
    const salts = [randomSalt(), randomSalt()];
    await cq.connect(alice).commitAnswer(quizId, answersCommitment(["multi"], salts[0]));
    await cq.connect(bob).commitAnswer(quizId, answersCommitment(["fail"], salts[1]));

    await time.increaseTo(timings.commit + 1n);
    await cq.connect(creator).revealSolution(quizId, questionSet.answers, questionSet.salts);
    await cq.connect(alice).revealAnswer(quizId, ["multi"], salts[0]);
    await cq.connect(bob).revealAnswer(quizId, ["fail"], salts[1]);

    await time.increaseTo(timings.reveal + 1n);
    await cq.finalizeWinners(quizId);

    await expectRevertCode(
      cq.connect(bob).claim(quizId, await usdc.getAddress(), ethers.ZeroAddress),
      cq,
      27
    );

    await cq.connect(alice).claimAuto(quizId, ethers.ZeroAddress);
  });

  it("supports permit registration and winner claims", async function () {
    const { cq, creator, alice, bob, carol, outsider, feeSink, dai, usdc } = await loadFixture(deployFixture);

    const now = BigInt(await time.latest());
    const base = now + 500n;
    const timings = {
      start: base,
      commit: base + 40n,
      reveal: base + 100n,
      claim: base + 160n,
    };
    const questionSet = buildQuestionSet(["permit"]);
    const entryFee = 10n ** 18n;
    const { quizId } = await createQuiz(cq, creator, await dai.getAddress(), entryFee, timings, questionSet);

    const deadline = BigInt(await time.latest()) + 3600n;
    const { v, r, s } = await signPermitToken(
      alice,
      dai,
      alice.address,
      await cq.getAddress(),
      entryFee,
      deadline
    );

    await cq.connect(alice).registerWithPermit(quizId, deadline, v, r, s);
    await registerMany(cq, quizId, [bob, carol, outsider, feeSink], dai, entryFee);
    await time.increaseTo(timings.start + 1n);

    const salt = randomSalt();
    await cq.connect(alice).commitAnswer(quizId, answersCommitment(["permit"], salt));

    await time.increaseTo(timings.commit + 1n);
    await cq.connect(creator).revealSolution(quizId, questionSet.answers, questionSet.salts);
    await cq.connect(alice).revealAnswer(quizId, ["permit"], salt);

    await time.increaseTo(timings.reveal + 1n);
    await cq.finalizeWinners(quizId);

    await cq.connect(alice).claim(quizId, await dai.getAddress(), ethers.ZeroAddress);
  });

  it("pause blocks commits and resumes afterwards", async function () {
    const { cq, creator, owner, alice, bob, carol, outsider, feeSink, usdc } = await loadFixture(deployFixture);

    const now = BigInt(await time.latest());
    const base = now + 500n;
    const timings = {
      start: base,
      commit: base + 40n,
      reveal: base + 100n,
      claim: base + 160n,
    };
    const questionSet = buildQuestionSet(["pause"]);
    const entryFee = 1_000_000n;
    const { quizId } = await createQuiz(cq, creator, await usdc.getAddress(), entryFee, timings, questionSet);

    await usdc.connect(alice).approve(await cq.getAddress(), entryFee);
    await cq.connect(alice).register(quizId);
    await registerMany(cq, quizId, [bob, carol, outsider, feeSink], usdc, entryFee);

    await time.increaseTo(timings.start + 1n);
    await cq.connect(owner).pause();
    await expect(
      cq.connect(alice).commitAnswer(quizId, answersCommitment(["pause"], randomSalt()))
    ).to.be.revertedWithCustomError(cq, "EnforcedPause");
    await cq.connect(owner).unpause();

    const salt = randomSalt();
    await cq.connect(alice).commitAnswer(quizId, answersCommitment(["pause"], salt));

    await time.increaseTo(timings.commit + 1n);
    await cq.connect(creator).revealSolution(quizId, questionSet.answers, questionSet.salts);
    await cq.connect(alice).revealAnswer(quizId, ["pause"], salt);
    await time.increaseTo(timings.reveal + 1n);
    await cq.finalizeWinners(quizId);
  });

  it("access control guards admin setters", async function () {
    const { cq, owner, outsider, usdc } = await loadFixture(deployFixture);

    await expect(
      cq.connect(outsider).setAcceptedToken(await usdc.getAddress(), true, 1n)
    ).to.be.revertedWithCustomError(cq, "OwnableUnauthorizedAccount");
    await expectRevertCode(cq.connect(owner).setAcceptedToken(ethers.ZeroAddress, true, 1n), cq, 8);
    const ZeroToken = await ethers.getContractFactory("TestERC20");
    const zero: any = await ZeroToken.deploy("Zero", "ZERO", 0);
    await zero.waitForDeployment();
    await expectRevertCode(cq.connect(owner).setAcceptedToken(await zero.getAddress(), true, 1n), cq, 38);
  });

  it("rejects fee-on-transfer tokens on register", async function () {
    const { cq, owner, creator, alice, feeTok } = await loadFixture(deployFixture);

    await cq.connect(owner).setAcceptedToken(await feeTok.getAddress(), true, 1n);

    const now = BigInt(await time.latest());
    const base = now + 500n;
    const timings = {
      start: base,
      commit: base + 40n,
      reveal: base + 90n,
      claim: base + 150n,
    };
    const questionSet = buildQuestionSet(["fee"]);
    const entryFee = 100n * 10n ** 18n;
    const { quizId } = await createQuiz(cq, creator, await feeTok.getAddress(), entryFee, timings, questionSet);

    await feeTok.connect(alice).approve(await cq.getAddress(), entryFee);
    await expectRevertCode(cq.connect(alice).register(quizId), cq, 11);
  });

  it("allows refunds when zero winners are finalized", async function () {
    const { cq, creator, alice, bob, carol, outsider, feeSink, usdc } = await loadFixture(deployFixture);

    const now = BigInt(await time.latest());
    const base = now + 400n;
    const timings = {
      start: base,
      commit: base + 60n,
      reveal: base + 130n,
      claim: base + 200n,
    };
    const questionSet = buildQuestionSet(["solo"]);
    const entryFee = 1_000_000n;
    const { quizId } = await createQuiz(cq, creator, await usdc.getAddress(), entryFee, timings, questionSet);

    const players = [alice, bob, carol, outsider, feeSink];
    await registerMany(cq, quizId, players, usdc, entryFee);

    await time.increaseTo(timings.commit + 1n);
    await cq.connect(creator).revealSolution(quizId, questionSet.answers, questionSet.salts);
    await time.increaseTo(timings.reveal + 1n);
    await expect(cq.finalizeWinners(quizId)).to.emit(cq, "WinnersFinalized").withArgs(quizId, 0);

    const balBefore = await usdc.balanceOf(alice.address);
    await expect(cq.connect(alice).refund(quizId, ethers.ZeroAddress)).to.emit(cq, "Refunded");
    const balAfter = await usdc.balanceOf(alice.address);
    expect(balAfter - balBefore).to.equal(entryFee);

    const quizState = await cq.quizzes(quizId);
    expect(quizState.activeRegistrations).to.equal(quizState.registeredCount - 1n);
  });

  it("allows refunds when reveal deadline passes without a solution", async function () {
    const { cq, creator, alice, bob, carol, outsider, feeSink, usdc } = await loadFixture(deployFixture);

    const now = BigInt(await time.latest());
    const base = now + 300n;
    const timings = {
      start: base,
      commit: base + 50n,
      reveal: base + 90n,
      claim: base + 160n,
    };
    const questionSet = buildQuestionSet(["alpha"]);
    const entryFee = 1_000_000n;
    const { quizId } = await createQuiz(cq, creator, await usdc.getAddress(), entryFee, timings, questionSet);

    const players = [alice, bob, carol, outsider, feeSink];
    await registerMany(cq, quizId, players, usdc, entryFee);

    await time.increaseTo(timings.reveal + 5n);

    const bobBefore = await usdc.balanceOf(bob.address);
    await expect(cq.connect(bob).refund(quizId, ethers.ZeroAddress)).to.emit(cq, "Refunded");
    const bobAfter = await usdc.balanceOf(bob.address);
    expect(bobAfter - bobBefore).to.equal(entryFee);

    const quizState = await cq.quizzes(quizId);
    expect(quizState.activeRegistrations).to.equal(quizState.registeredCount - 1n);
  });
});
