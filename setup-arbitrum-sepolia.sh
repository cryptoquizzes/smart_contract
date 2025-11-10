#!/bin/bash

# Setup Arbitrum Sepolia Deployment
# This script configures the environment for testing and deployment

echo "🚀 Setting up Arbitrum Sepolia deployment..."

# Create .env file
cat > .env << 'EOF'
# Arbitrum Sepolia Configuration
PRIVATE_KEY=a4b22843c00de1d63f50d7e7df0d7577f95ae1ff523a3ffb312df80417478d19

# Fee Configuration
FEE_RECIPIENT=0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb
PLATFORM_FEE_BPS=500

# Network RPC URLs
ARBITRUM_SEPOLIA_RPC=https://sepolia-rollup.arbitrum.io/rpc

# Optional: Arbiscan API key for contract verification
# Get yours from https://arbiscan.io/myapikey
ARBISCAN_API_KEY=

# Testnet Configuration
MAX_WINNERS_BPS=2000
REFERRAL_BPS=300
REFERRER_SHARE_BPS=300
EOF

echo "✅ .env file created!"
echo ""
echo "📝 Configuration:"
echo "   Network: Arbitrum Sepolia (Chain ID: 421614)"
echo "   RPC: https://sepolia-rollup.arbitrum.io/rpc"
echo "   Fee Recipient: 0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb"
echo "   Platform Fee: 5%"
echo ""
echo "⚠️  IMPORTANT: Get testnet ETH from Arbitrum Sepolia faucet:"
echo "   https://faucet.quicknode.com/arbitrum/sepolia"
echo ""
echo "🔑 Your deployment address:"
npx hardhat run scripts/get-address.js

echo ""
echo "✅ Setup complete! Ready to deploy."
