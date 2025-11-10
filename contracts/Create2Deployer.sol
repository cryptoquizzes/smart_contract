// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title Create2Deployer
 * @notice Universal CREATE2 deployer for deterministic addresses across chains
 * 
 * Deploy this factory FIRST on each chain, then use it to deploy CryptoQuizzes
 * with the same address everywhere!
 * 
 * Usage:
 * 1. Deploy this factory to each chain
 * 2. Use deploy() with same salt + bytecode = same address on all chains
 */
contract Create2Deployer {
    event Deployed(address indexed addr, bytes32 indexed salt, address indexed deployer);

    /**
     * @notice Deploy a contract using CREATE2
     * @param salt Unique salt for deterministic address
     * @param bytecode Contract creation bytecode
     * @return addr The address of the deployed contract
     */
    function deploy(bytes32 salt, bytes memory bytecode) external payable returns (address addr) {
        // Deploy using CREATE2
        assembly {
            addr := create2(
                callvalue(),           // wei sent with transaction
                add(bytecode, 0x20),   // actual bytecode (skip length prefix)
                mload(bytecode),       // bytecode length
                salt                   // salt for deterministic address
            )
        }
        
        // Check deployment success
        require(addr != address(0), "Create2Deployer: deployment failed");
        
        emit Deployed(addr, salt, msg.sender);
    }

    /**
     * @notice Compute the address for a given salt and bytecode
     * @param salt Unique salt for deterministic address
     * @param bytecode Contract creation bytecode
     * @return addr The predicted address
     */
    function computeAddress(bytes32 salt, bytes memory bytecode) external view returns (address addr) {
        bytes32 hash = keccak256(
            abi.encodePacked(
                bytes1(0xff),
                address(this),
                salt,
                keccak256(bytecode)
            )
        );
        addr = address(uint160(uint256(hash)));
    }

    /**
     * @notice Compute address using bytecode hash (more efficient)
     * @param salt Unique salt
     * @param bytecodeHash Hash of the contract bytecode
     * @return addr The predicted address
     */
    function computeAddressWithHash(bytes32 salt, bytes32 bytecodeHash) external view returns (address addr) {
        bytes32 hash = keccak256(
            abi.encodePacked(
                bytes1(0xff),
                address(this),
                salt,
                bytecodeHash
            )
        );
        addr = address(uint160(uint256(hash)));
    }
}
