import { expect } from "chai";
import "@openzeppelin/hardhat-upgrades";
import hre from "hardhat";
import { time, loadFixture } from "@nomicfoundation/hardhat-network-helpers";

const { ethers, upgrades } = hre;

const toBN = (n: string | number | bigint) => BigInt(n);

function packKeccak(types: string[], values: any[]) {
  return ethers.keccak256(ethers.solidityPacked(types as any, values as any));
}

function commitHash(answer: string, salt: string) {
  return packKeccak(["string", "bytes32"], [answer, salt]);
}

async function signPermit(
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
    const [owner, creator, alice, bob, carol, feeSink, outsider] = await ethers.getSigners();

    const CryptoQuizzes = await ethers.getContractFactory("CryptoQuizzes");
    const proxy = await upgrades.deployProxy(CryptoQuizzes, [feeSink.address, 500], { kind: "uups", unsafeAllow: ["constructor"] });
    await proxy.waitForDeployment();
    const proxyAny: any = proxy;

    const TestERC20 = await ethers.getContractFactory("TestERC20");
    const usdc: any = await TestERC20.deploy("USD Coin", "USDC", 6);
    await usdc.waitForDeployment();

    const TestERC20Permit = await ethers.getContractFactory("TestERC20Permit");
    const dai: any = await TestERC20Permit.deploy("DAI Stablecoin", "DAI", 18);
    await dai.waitForDeployment();

    const FeeTok = await ethers.getContractFactory("TestERC20FeeOnTransfer");
    const feeTok: any = await FeeTok.deploy("FEE", "FEE", 18, 100, feeSink.address); // 1% fee
    await feeTok.waitForDeployment();

    // Mint balances
    const mintUSDC = toBN(1_000_000_000n); // 1000 USDC (6d)
    const mintDAI = toBN(1_000_000_000_000_000_000n); // 1e18 = 1 DAI
    await usdc.mint(alice.address, mintUSDC);
    await usdc.mint(bob.address, mintUSDC);
    await usdc.mint(carol.address, mintUSDC);

    await dai.mint(alice.address, mintDAI * 1000n);
    await dai.mint(bob.address, mintDAI * 1000n);

    await feeTok.mint(alice.address, mintDAI * 1000n);

    // Configure accepted tokens
    await proxyAny.connect(owner).setAcceptedToken(await usdc.getAddress(), true, 1_000_000n); // 1 USDC
    await proxyAny.connect(owner).setAcceptedToken(await dai.getAddress(), true, 1_000_000_000_000_000_000n); // 1 DAI

    return { cq: proxyAny, owner, creator, alice, bob, carol, feeSink, outsider, usdc, dai, feeTok };
  }

  it("full happy-path flow: create -> commit -> reveal -> claim", async function () {
    const { cq, creator, alice, bob, feeSink, usdc } = await loadFixture(deployFixture);

    const now = BigInt(await time.latest());
    const start = now + 10n;
    const commitDeadline = start + 100n;
    const revealDeadline = commitDeadline + 100n;
    const claimDeadline = revealDeadline + 100n;

    const solution = "bitcoin";
    const solutionSalt = ethers.hexlify(ethers.randomBytes(32));
    const solutionCommit = commitHash(solution, solutionSalt);

    // Creator creates quiz
    const entryFee = 1_000_000n; // 1 USDC
    const txCreate = await cq.connect(creator).createQuiz(
      await usdc.getAddress(),
      entryFee,
      start,
      commitDeadline,
      revealDeadline,
      claimDeadline,
      solutionCommit
    );
    const receipt = await txCreate.wait();
    const quizId = await cq.quizCount();

    // Move to start and commit phase
    await time.increaseTo(start + 1n);

    // Alice winner, Bob loser
    const aliceSalt = ethers.hexlify(ethers.randomBytes(32));
    const bobSalt = ethers.hexlify(ethers.randomBytes(32));

    await usdc.connect(alice).approve(await cq.getAddress(), entryFee);
    await usdc.connect(bob).approve(await cq.getAddress(), entryFee);

    await expect(cq.connect(alice).commitAnswer(quizId, commitHash(solution, aliceSalt)))
      .to.emit(cq, "AnswerCommitted");
    await expect(cq.connect(bob).commitAnswer(quizId, commitHash("wrong", bobSalt)))
      .to.emit(cq, "AnswerCommitted");

    // After commit deadline, no commits allowed
    await time.increaseTo(commitDeadline + 1n);
    await expect(cq.connect(bob).commitAnswer(quizId, commitHash("late", ethers.hexlify(ethers.randomBytes(32)))))
      .to.be.revertedWith("commit closed");

    // Reveal with wrong data fails
    await expect(cq.connect(creator).revealSolution(quizId, "BITCOIN", solutionSalt)).to.be.revertedWith("bad reveal");

    // Reveal correct solution
    await expect(cq.connect(creator).revealSolution(quizId, solution, solutionSalt))
      .to.emit(cq, "SolutionRevealed");

    // Alice reveals correct answer, Bob reveals wrong
    await expect(cq.connect(alice).revealAnswer(quizId, solution, aliceSalt))
      .to.emit(cq, "AnswerRevealed").withArgs(quizId, alice.address, true);
    await expect(cq.connect(bob).revealAnswer(quizId, "wrong", bobSalt))
      .to.emit(cq, "AnswerRevealed").withArgs(quizId, bob.address, false);

    // Move to claim phase
    await time.increaseTo(revealDeadline + 1n);

    const totalCommitted = await (await cq.quizzes(quizId)).totalCommitted; // 2 * entryFee
    expect(totalCommitted).to.equal(2n * entryFee);

    const feeBps = await cq.platformFeeBps();
    const expectedFee = (2n * entryFee * BigInt(feeBps)) / 10000n; // 10,000 bps

    const feeSinkBalBefore = await usdc.balanceOf(feeSink.address);

    // Only the winner can claim; losers revert
    await expect(cq.connect(bob).claim(quizId, ethers.ZeroAddress)).to.be.revertedWith("not winner");

    // Alice claims; fee deducted once here
    const netPool = 2n * entryFee - expectedFee;
    const expectedAlice = netPool; // only winner

    await expect(cq.connect(alice).claim(quizId, ethers.ZeroAddress))
      .to.emit(cq, "Claimed");

    const feeSinkBalAfter = await usdc.balanceOf(feeSink.address);
    expect(feeSinkBalAfter - feeSinkBalBefore).to.equal(expectedFee);

    // No leftover to sweep; after claim window sweep should revert due to nothing
    await time.increaseTo(claimDeadline + 1n);
    await expect(cq.connect(creator).sweepUnclaimed(quizId, ethers.ZeroAddress)).to.be.revertedWith("nothing");
  });

  it("multiple winners: remainder goes to last claimer", async function () {
    const { cq, creator, alice, bob, carol, outsider, feeSink, usdc } = await loadFixture(deployFixture);

    const now = BigInt(await time.latest());
    const start = now + 100n;
    const commitDeadline = start + 50n;
    const revealDeadline = commitDeadline + 10n;
    const claimDeadline = revealDeadline + 10n;

    const entryFee = 1_000_000n; // 1 USDC
    const solution = "answer";
    const solSalt = ethers.hexlify(ethers.randomBytes(32));
    const solCommit = commitHash(solution, solSalt);

    // Create quiz
    await cq.connect(creator).createQuiz(
      await usdc.getAddress(), entryFee, start, commitDeadline, revealDeadline, claimDeadline, solCommit
    );
    const quizId = await cq.quizCount();

    // Prepare 5 participants: alice, bob, carol, outsider, creator
    // Mint USDC to outsider and creator for commits
    await usdc.mint(outsider.address, 10_000_000n);
    await usdc.mint(creator.address, 10_000_000n);

    const salts = [
      ethers.hexlify(ethers.randomBytes(32)),
      ethers.hexlify(ethers.randomBytes(32)),
      ethers.hexlify(ethers.randomBytes(32)),
      ethers.hexlify(ethers.randomBytes(32)),
      ethers.hexlify(ethers.randomBytes(32)),
    ];

    // Approvals
    await usdc.connect(alice).approve(await cq.getAddress(), entryFee);
    await usdc.connect(bob).approve(await cq.getAddress(), entryFee);
    await usdc.connect(carol).approve(await cq.getAddress(), entryFee);
    await usdc.connect(outsider).approve(await cq.getAddress(), entryFee);
    await usdc.connect(creator).approve(await cq.getAddress(), entryFee);

    // Move into commit window
    await time.increaseTo(start + 1n);
    // Commits: 5 commits (ample window)
    await cq.connect(alice).commitAnswer(quizId, commitHash(solution, salts[0])); // winner
    await cq.connect(bob).commitAnswer(quizId, commitHash(solution, salts[1]));   // winner
    await cq.connect(carol).commitAnswer(quizId, commitHash("nope", salts[2]));  // loser
    await cq.connect(outsider).commitAnswer(quizId, commitHash(solution, salts[3])); // winner
    await cq.connect(creator).commitAnswer(quizId, commitHash("wrong", salts[4]));   // loser

    await time.increaseTo(commitDeadline + 1n);
    await cq.connect(creator).revealSolution(quizId, solution, solSalt);

    // Reveal
    await cq.connect(alice).revealAnswer(quizId, solution, salts[0]);
    await cq.connect(bob).revealAnswer(quizId, solution, salts[1]);
    await cq.connect(carol).revealAnswer(quizId, "nope", salts[2]);
    await cq.connect(outsider).revealAnswer(quizId, solution, salts[3]);
    await cq.connect(creator).revealAnswer(quizId, "wrong", salts[4]);

    await time.increaseTo(revealDeadline + 1n);

    const totalCommitted = await (await cq.quizzes(quizId)).totalCommitted; // 5 * entryFee
    expect(totalCommitted).to.equal(5n * entryFee);
    const feeBps = await cq.platformFeeBps();
    const expectedFee = (totalCommitted * BigInt(feeBps)) / 10000n; // exact integer
    const netPool = totalCommitted - expectedFee;

    // 3 winners -> distribute pro-rata with remainder going to earliest claimants
    const perShare = netPool / 3n;
    const remainder = netPool % 3n;
    expect(perShare).to.be.greaterThan(0n);

    const expected = [perShare, perShare, perShare];
    let remainderLeft = remainder;
    for (let i = 0; i < expected.length && remainderLeft > 0n; i++) {
      expected[i] += 1n;
      remainderLeft -= 1n;
    }

    const balA0 = await usdc.balanceOf(alice.address);
    await cq.connect(alice).claim(quizId, ethers.ZeroAddress);
    const balA1 = await usdc.balanceOf(alice.address);
    expect(balA1 - balA0).to.equal(expected[0]);

    const balB0 = await usdc.balanceOf(bob.address);
    await cq.connect(bob).claim(quizId, ethers.ZeroAddress);
    const balB1 = await usdc.balanceOf(bob.address);
    expect(balB1 - balB0).to.equal(expected[1]);

    const balO0 = await usdc.balanceOf(outsider.address);
    await cq.connect(outsider).claim(quizId, ethers.ZeroAddress);
    const balO1 = await usdc.balanceOf(outsider.address);
    expect(balO1 - balO0).to.equal(expected[2]);
  });

  it("enforces positive claim window", async function () {
    const { cq, creator, usdc } = await loadFixture(deployFixture);

    const now = BigInt(await time.latest());
    const start = now + 10n;
    const commitDeadline = start + 10n;
    const revealDeadline = commitDeadline + 10n;
    const solutionCommit = commitHash("answer", ethers.hexlify(ethers.randomBytes(32)));

    await expect(
      cq.connect(creator).createQuiz(
        await usdc.getAddress(),
        1_000_000n,
        start,
        commitDeadline,
        revealDeadline,
        revealDeadline,
        solutionCommit
      )
    ).to.be.revertedWith("claim time");
  });

  it("distributes uneven pools for zero-decimal tokens without reverting", async function () {
    const { cq, owner, creator, alice, bob, carol, outsider, feeSink } = await loadFixture(deployFixture);

    const Token0 = await ethers.getContractFactory("TestERC20");
    const zeroToken: any = await Token0.deploy("Zero", "ZERO", 0);
    await zeroToken.waitForDeployment();

    const entryFee = 1n;
    // mint small balances
    for (const signer of [alice, bob, carol, outsider]) {
      await zeroToken.mint(signer.address, 10n);
      await zeroToken.connect(signer).approve(await cq.getAddress(), entryFee);
    }

    await cq.connect(owner).setAcceptedToken(await zeroToken.getAddress(), true, entryFee);
    await cq.connect(owner).setPlatformFee(feeSink.address, 2500);

    const now = BigInt(await time.latest());
    const start = now + 10n;
    const commitDeadline = start + 10n;
    const revealDeadline = commitDeadline + 10n;
    const claimDeadline = revealDeadline + 10n;

    const solution = "zero";
    const salt = ethers.hexlify(ethers.randomBytes(32));
    const commit = commitHash(solution, salt);

    await cq.connect(creator).createQuiz(
      await zeroToken.getAddress(),
      entryFee,
      start,
      commitDeadline,
      revealDeadline,
      claimDeadline,
      commit
    );
    const quizId = await cq.quizCount();

    await time.increaseTo(start + 1n);

    const salts = [
      ethers.hexlify(ethers.randomBytes(32)),
      ethers.hexlify(ethers.randomBytes(32)),
      ethers.hexlify(ethers.randomBytes(32)),
      ethers.hexlify(ethers.randomBytes(32)),
    ];

    await cq.connect(alice).commitAnswer(quizId, commitHash(solution, salts[0]));
    await cq.connect(bob).commitAnswer(quizId, commitHash(solution, salts[1]));
    await cq.connect(carol).commitAnswer(quizId, commitHash(solution, salts[2]));
    await cq.connect(outsider).commitAnswer(quizId, commitHash(solution, salts[3]));

    await time.increaseTo(commitDeadline + 1n);
    await cq.connect(creator).revealSolution(quizId, solution, salt);

    await cq.connect(alice).revealAnswer(quizId, solution, salts[0]);
    await cq.connect(bob).revealAnswer(quizId, solution, salts[1]);
    await cq.connect(carol).revealAnswer(quizId, solution, salts[2]);
    await cq.connect(outsider).revealAnswer(quizId, solution, salts[3]);

    await time.increaseTo(revealDeadline + 1n);

    // fee should have captured one token (25% of 4 entries)
    const feeSinkBefore = await zeroToken.balanceOf(feeSink.address);

    expect(await cq.claimable(quizId, alice.address)).to.equal(1n);
    await expect(cq.connect(alice).claim(quizId, ethers.ZeroAddress))
      .to.emit(cq, "Claimed")
      .withArgs(quizId, alice.address, 1n);

    expect(await cq.claimable(quizId, bob.address)).to.equal(1n);
    await expect(cq.connect(bob).claim(quizId, ethers.ZeroAddress))
      .to.emit(cq, "Claimed")
      .withArgs(quizId, bob.address, 1n);

    expect(await cq.claimable(quizId, carol.address)).to.equal(1n);
    await expect(cq.connect(carol).claim(quizId, ethers.ZeroAddress))
      .to.emit(cq, "Claimed")
      .withArgs(quizId, carol.address, 1n);

    expect(await cq.claimable(quizId, outsider.address)).to.equal(0n);
    await expect(cq.connect(outsider).claim(quizId, ethers.ZeroAddress))
      .to.emit(cq, "Claimed")
      .withArgs(quizId, outsider.address, 0n);

    const feeSinkAfter = await zeroToken.balanceOf(feeSink.address);
    expect(feeSinkAfter - feeSinkBefore).to.equal(1n);

    const quizData = await cq.quizzes(quizId);
    expect(quizData.claimedOut).to.equal(3n);

    await time.increaseTo(claimDeadline + 1n);
    await expect(cq.connect(creator).sweepUnclaimed(quizId, ethers.ZeroAddress)).to.be.revertedWith("nothing");
  });

  it("refunds when solution not revealed", async function () {
    const { cq, creator, alice, usdc } = await loadFixture(deployFixture);

    const now = BigInt(await time.latest());
    const start = now + 1n;
    const commitDeadline = start + 50n;
    const revealDeadline = commitDeadline + 50n;

    const entryFee = 1_000_000n;
    const solutionCommit = commitHash("x", ethers.hexlify(ethers.randomBytes(32)));
    const tx = await cq.connect(creator).createQuiz(
      await usdc.getAddress(),
      entryFee,
      start,
      commitDeadline,
      revealDeadline,
      revealDeadline + 50n,
      solutionCommit
    );
    const quizId = await cq.quizCount();

    await time.increaseTo(start + 1n);
    await usdc.connect(alice).approve(await cq.getAddress(), entryFee);
    await cq.connect(alice).commitAnswer(quizId, commitHash("y", ethers.hexlify(ethers.randomBytes(32))));

    // creator never reveals; after reveal window refunds are open
    await time.increaseTo(revealDeadline + 1n);
    const balBefore = await usdc.balanceOf(alice.address);
    await expect(cq.connect(alice).refund(quizId, ethers.ZeroAddress)).to.emit(cq, "Refunded");
    const balAfter = await usdc.balanceOf(alice.address);
    expect(balAfter - balBefore).to.equal(entryFee);
  });

  it("fee-on-transfer tokens are rejected on commit", async function () {
    const { cq, owner, creator, alice, feeTok } = await loadFixture(deployFixture);

    await cq.connect(owner).setAcceptedToken(await feeTok.getAddress(), true, 1n);

    const now = BigInt(await time.latest());
    const start = now + 1n;
    const commitDeadline = start + 10n;
    const revealDeadline = commitDeadline + 10n;

    const solutionCommit = commitHash("s", ethers.hexlify(ethers.randomBytes(32)));
    const entryFee = 100n * 10n ** 18n;
    await cq.connect(creator).createQuiz(
      await feeTok.getAddress(),
      entryFee,
      start,
      commitDeadline,
      revealDeadline,
      revealDeadline + 10n,
      solutionCommit
    );
    const quizId = await cq.quizCount();

    await time.increaseTo(start + 1n);
    await feeTok.connect(alice).approve(await cq.getAddress(), entryFee);
    await expect(cq.connect(alice).commitAnswer(quizId, commitHash("a", ethers.hexlify(ethers.randomBytes(32)))))
      .to.be.revertedWith("fee-on-transfer");
  });

  it("pause blocks state-changing calls", async function () {
    const { cq, owner, creator, alice, usdc } = await loadFixture(deployFixture);

    const now = BigInt(await time.latest());
    const start = now + 1n;
    const commitDeadline = start + 10n;
    const revealDeadline = commitDeadline + 10n;
    const entryFee = 1_000_000n;
    const sc = commitHash("s", ethers.hexlify(ethers.randomBytes(32)));
    await cq.connect(creator).createQuiz(
      await usdc.getAddress(), entryFee, start, commitDeadline, revealDeadline, revealDeadline + 10n, sc
    );
    const quizId = await cq.quizCount();

    await time.increaseTo(start + 1n);
    await usdc.connect(alice).approve(await cq.getAddress(), entryFee);

    await cq.connect(owner).pause();
    await expect(cq.connect(alice).commitAnswer(quizId, sc)).to.be.revertedWithCustomError(cq, "EnforcedPause");
    await cq.connect(owner).unpause();
    await expect(cq.connect(alice).commitAnswer(quizId, sc)).to.emit(cq, "AnswerCommitted");
  });

  it("access controls and errors", async function () {
    const { cq, owner, outsider, usdc } = await loadFixture(deployFixture);
    await expect(cq.connect(outsider).setAcceptedToken(await usdc.getAddress(), true, 1n))
      .to.be.revertedWithCustomError(cq, "OwnableUnauthorizedAccount");

    await expect(cq.connect(owner).setPlatformFee(ethers.ZeroAddress, 100)).to.be.revertedWith("recipient");
    await expect(cq.connect(owner).setPlatformFee(owner.address, 3000)).to.be.revertedWith("bps");
  });

  it("permit path works", async function () {
    const { cq, creator, alice, dai } = await loadFixture(deployFixture);

    const now = BigInt(await time.latest());
    const start = now + 1n;
    const commitDeadline = start + 10n;
    const revealDeadline = commitDeadline + 10n;

    const entryFee = 10n ** 18n; // 1 DAI
    const sc = commitHash("s", ethers.hexlify(ethers.randomBytes(32)));
    await cq.connect(creator).createQuiz(
      await dai.getAddress(), entryFee, start, commitDeadline, revealDeadline, revealDeadline + 10n, sc
    );
    const quizId = await cq.quizCount();

    await time.increaseTo(start + 1n);

    const deadline = BigInt(await time.latest()) + 3600n;
    const { v, r, s } = await signPermit(
      alice,
      dai,
      alice.address,
      await cq.getAddress(),
      entryFee,
      deadline
    );

    await expect(cq.connect(alice).commitAnswerWithPermit(quizId, sc, deadline, v, r, s))
      .to.emit(cq, "AnswerCommitted");
  });

  it("upgrade preserves state and adds new function", async function () {
    const { cq, creator, alice, usdc } = await loadFixture(deployFixture);

    const now = BigInt(await time.latest());
    const start = now + 1n;
    const commitDeadline = start + 10n;
    const revealDeadline = commitDeadline + 10n;

    const entryFee = 1_000_000n;
    const sc = commitHash("s", ethers.hexlify(ethers.randomBytes(32)));
    await cq.connect(creator).createQuiz(
      await usdc.getAddress(), entryFee, start, commitDeadline, revealDeadline, revealDeadline + 10n, sc
    );

    // Upgrade
    const V2 = await ethers.getContractFactory("CryptoQuizzesV2");
    const upgraded = await upgrades.upgradeProxy(await cq.getAddress(), V2, { kind: "uups", unsafeAllow: ["constructor"] });
    const upgradedAny: any = upgraded;
    expect(await upgraded.version()).to.equal("v2");

    // State still intact; create another quiz works with fresh future windows
    const now2 = BigInt(await time.latest());
    const start2 = now2 + 100n;
    const commit2 = start2 + 10n;
    const reveal2 = commit2 + 10n;
    await upgradedAny.connect(creator).createQuiz(
      await usdc.getAddress(), entryFee, start2, commit2, reveal2, reveal2 + 20n, sc
    );
    expect(await upgradedAny.quizCount()).to.equal(2n);
  });

  it("no-winner case -> sweep after claim window", async function () {
    const { cq, creator, alice, bob, usdc } = await loadFixture(deployFixture);

    const now = BigInt(await time.latest());
    const start = now + 1n;
    const commitDeadline = start + 10n;
    const revealDeadline = commitDeadline + 10n;
    const claimDeadline = revealDeadline + 10n;

    const entryFee = 1_000_000n;
    const solution = "s";
    const solSalt = ethers.hexlify(ethers.randomBytes(32));
    const sc = commitHash(solution, solSalt);

    await cq.connect(creator).createQuiz(
      await usdc.getAddress(), entryFee, start, commitDeadline, revealDeadline, claimDeadline, sc
    );
    const quizId = await cq.quizCount();

    await time.increaseTo(start + 1n);
    await usdc.connect(alice).approve(await cq.getAddress(), entryFee);
    await usdc.connect(bob).approve(await cq.getAddress(), entryFee);
    await cq.connect(alice).commitAnswer(quizId, commitHash("wrong", ethers.hexlify(ethers.randomBytes(32))));
    await cq.connect(bob).commitAnswer(quizId, commitHash("nope", ethers.hexlify(ethers.randomBytes(32))));

    await time.increaseTo(commitDeadline + 1n);
    await cq.connect(creator).revealSolution(quizId, solution, solSalt);

    await time.increaseTo(claimDeadline + 1n);
    const balBefore = await usdc.balanceOf(creator.address);
    await expect(cq.connect(creator).sweepUnclaimed(quizId, ethers.ZeroAddress)).to.emit(cq, "FundsSwept");
    const balAfter = await usdc.balanceOf(creator.address);
    expect(balAfter > balBefore).to.be.true;
  });

  it("views: claimable and windows", async function () {
    const { cq, creator, alice, usdc } = await loadFixture(deployFixture);
    const now = BigInt(await time.latest());
    const start = now + 1n;
    const commitDeadline = start + 10n;
    const revealDeadline = commitDeadline + 10n;
    const claimDeadline = revealDeadline + 10n;

    const entryFee = 1_000_000n;
    const sol = "win";
    const solSalt = ethers.hexlify(ethers.randomBytes(32));
    const sc = commitHash(sol, solSalt);

    await cq.connect(creator).createQuiz(
      await usdc.getAddress(), entryFee, start, commitDeadline, revealDeadline, claimDeadline, sc
    );
    const quizId = (await cq.quizCount()).toString();

    await time.increaseTo(start + 1n);
    await usdc.connect(alice).approve(await cq.getAddress(), entryFee);
    const aSalt = ethers.hexlify(ethers.randomBytes(32));
    await cq.connect(alice).commitAnswer(quizId, commitHash(sol, aSalt));

    await time.increaseTo(commitDeadline + 1n);
    await cq.connect(creator).revealSolution(quizId, sol, solSalt);

    await cq.connect(alice).revealAnswer(quizId, sol, aSalt);

    await time.increaseTo(revealDeadline + 1n);
    const claimable = await cq.claimable(quizId, alice.address);
    expect(claimable > 0n).to.eq(true);

    const win = await cq.windows(quizId);
    expect(win[0]).to.equal(start);
    expect(win[1]).to.equal(commitDeadline);
    expect(win[2]).to.equal(revealDeadline);
    expect(win[3]).to.equal(claimDeadline);
  });
});
