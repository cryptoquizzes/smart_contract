require('ts-node/register');
require('@nomicfoundation/hardhat-toolbox');
require('@openzeppelin/hardhat-upgrades');
require('hardhat-watcher');
require('hardhat-contract-sizer');
require('dotenv').config();
const path = require('path');
const os = require('os');

const TMP_CACHE = path.join(os.tmpdir(), 'cq-hardhat-cache');
const TMP_ARTIFACTS = path.join(os.tmpdir(), 'cq-hardhat-artifacts');

const {
  PRIVATE_KEY,
  SEPOLIA_RPC_URL,
  BASE_RPC_URL,
  ARBITRUM_RPC_URL,
  OPTIMISM_RPC_URL,
  POLYGON_RPC_URL,
  BSC_RPC_URL,
  AVALANCHE_RPC_URL,
  ETHERSCAN_API_KEY,
  BASESCAN_API_KEY,
  POLYGONSCAN_API_KEY,
  BSCSCAN_API_KEY,
  ARBISCAN_API_KEY,
  OPTIMISTIC_ETHERSCAN_API_KEY,
  SNOWTRACE_API_KEY,
} = process.env;

const accounts = PRIVATE_KEY ? [PRIVATE_KEY] : [];

module.exports = {
  solidity: {
    version: '0.8.28',
    settings: {
      optimizer: { enabled: true, runs: 200 },
      viaIR: true,
      metadata: { bytecodeHash: 'none' },
    },
  },
  paths: {
    tests: "./test",
    cache: TMP_CACHE,
    artifacts: TMP_ARTIFACTS
  },
  mocha: {
    timeout: 100000,
    require: ['ts-node/register'],
    extension: ['ts'],
    spec: 'test/**/*.ts'
  },
  networks: {
    hardhat: { allowUnlimitedContractSize: true },
    sepolia: { url: SEPOLIA_RPC_URL || '', accounts },
    base: { 
      url: BASE_RPC_URL || 'https://mainnet.base.org', 
      accounts,
      chainId: 8453
    },
    baseSepolia: { 
      url: BASE_RPC_URL || 'https://sepolia.base.org', 
      accounts,
      chainId: 84532
    },
    arbitrum: { url: ARBITRUM_RPC_URL || '', accounts },
    arbitrumSepolia: {
      url: 'https://sepolia-rollup.arbitrum.io/rpc',
      accounts,
      chainId: 421614
    },
    optimism: { url: OPTIMISM_RPC_URL || '', accounts },
    polygon: { url: POLYGON_RPC_URL || '', accounts },
    bsc: { url: BSC_RPC_URL || '', accounts },
    avalanche: { url: AVALANCHE_RPC_URL || '', accounts },
  },
  contractSizer: {
    alphaSort: true,
    disambiguatePaths: false,
    runOnCompile: false,
    strict: false,
    only: ['CryptoQuizzes', 'CryptoQuizzesV2'],
  },
  etherscan: {
    apiKey: {
      sepolia: ETHERSCAN_API_KEY || '',
      base: BASESCAN_API_KEY || '',
      baseSepolia: BASESCAN_API_KEY || '',
      polygon: POLYGONSCAN_API_KEY || '',
      bsc: BSCSCAN_API_KEY || '',
      arbitrumOne: ARBISCAN_API_KEY || '',
      arbitrumSepolia: ARBISCAN_API_KEY || '',
      optimisticEthereum: OPTIMISTIC_ETHERSCAN_API_KEY || '',
      avalanche: SNOWTRACE_API_KEY || '',
    },
    customChains: [
      {
        network: "baseSepolia",
        chainId: 84532,
        urls: {
          apiURL: "https://api-sepolia.basescan.org/api",
          browserURL: "https://sepolia.basescan.org"
        }
      },
      {
        network: "arbitrumSepolia",
        chainId: 421614,
        urls: {
          apiURL: "https://api-sepolia.arbiscan.io/api",
          browserURL: "https://sepolia.arbiscan.io"
        }
      }
    ]
  },
  watcher: {
    compilation: {
      tasks: ['compile'],
      files: ['./contracts'],
      verbose: true,
    },
    test: {
      tasks: [{ command: 'test', params: { testFiles: ['./test/CryptoQuizzes.test.ts'] } }],
      files: ['./contracts/**/*', './test/**/*'],
      verbose: true,
    },
  },
};
