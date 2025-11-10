#!/bin/bash

# Complete Test and Deployment Script for Arbitrum Sepolia
# This script runs tests locally, then deploys to Arbitrum Sepolia

set -e  # Exit on error

echo "🧪 CryptoQuizzes - Test & Deploy to Arbitrum Sepolia"
echo "=================================================="
echo ""

# Colors
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Step 1: Check if .env exists
if [ ! -f .env ]; then
    echo -e "${RED}❌ .env file not found!${NC}"
    echo "Run: ./setup-arbitrum-sepolia.sh first"
    exit 1
fi

# Step 2: Get deployment address
echo -e "${BLUE}📍 Deployment Address:${NC}"
DEPLOYER_ADDRESS=$(npx hardhat run scripts/get-address.js 2>/dev/null)
echo "   $DEPLOYER_ADDRESS"
echo ""

# Step 3: Check balance
echo -e "${BLUE}💰 Checking balance on Arbitrum Sepolia...${NC}"
BALANCE=$(cast balance $DEPLOYER_ADDRESS --rpc-url https://sepolia-rollup.arbitrum.io/rpc 2>/dev/null || echo "0")

if [ "$BALANCE" == "0" ]; then
    echo -e "${YELLOW}⚠️  No balance found!${NC}"
    echo ""
    echo "Get testnet ETH from:"
    echo "  🔗 https://faucet.quicknode.com/arbitrum/sepolia"
    echo "  🔗 https://www.alchemy.com/faucets/arbitrum-sepolia"
    echo ""
    echo "Send to: $DEPLOYER_ADDRESS"
    echo ""
    read -p "Press Enter after getting testnet ETH..."
else
    echo -e "${GREEN}✓ Balance: $(cast --to-unit $BALANCE ether 2>/dev/null || echo 'N/A') ETH${NC}"
fi
echo ""

# Step 4: Install dependencies
echo -e "${BLUE}📦 Installing dependencies...${NC}"
npm install --silent
echo -e "${GREEN}✓ Dependencies installed${NC}"
echo ""

# Step 5: Compile contracts
echo -e "${BLUE}🔨 Compiling contracts...${NC}"
npx hardhat compile
echo -e "${GREEN}✓ Compilation complete${NC}"
echo ""

# Step 6: Run local tests
echo -e "${BLUE}🧪 Running local tests...${NC}"
echo "================================"
npx hardhat test

if [ $? -eq 0 ]; then
    echo -e "${GREEN}✓ All tests passed!${NC}"
else
    echo -e "${RED}❌ Tests failed!${NC}"
    exit 1
fi
echo ""

# Step 7: Deploy to Arbitrum Sepolia
echo -e "${YELLOW}🚀 Ready to deploy to Arbitrum Sepolia?${NC}"
read -p "Press Enter to continue or Ctrl+C to cancel..."
echo ""

echo -e "${BLUE}🚀 Deploying CryptoQuizzes to Arbitrum Sepolia...${NC}"
echo "=================================================="

# Deploy script
npx hardhat run scripts/deploy-upgradeable.ts --network arbitrumSepolia

if [ $? -eq 0 ]; then
    echo ""
    echo -e "${GREEN}✅ DEPLOYMENT SUCCESSFUL!${NC}"
    echo ""
    echo "📝 Next steps:"
    echo "   1. Save the contract addresses shown above"
    echo "   2. Verify contract on Arbiscan (optional):"
    echo "      npx hardhat verify --network arbitrumSepolia <CONTRACT_ADDRESS>"
    echo "   3. Update frontend config with deployed address"
    echo ""
    echo "🔗 View on Arbiscan:"
    echo "   https://sepolia.arbiscan.io/address/$DEPLOYER_ADDRESS"
else
    echo -e "${RED}❌ Deployment failed!${NC}"
    exit 1
fi
