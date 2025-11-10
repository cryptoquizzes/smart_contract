// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface Vm {
    function warp(uint256) external;
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function expectRevert(bytes calldata) external;
    function addr(uint256) external returns (address);
    function sign(uint256, bytes32) external returns (uint8, bytes32, bytes32);
}

abstract contract TestBase {
    // retain the canonical Foundry `vm` naming for cheatcodes
    // forge-lint: disable-next-line(screaming-snake-case-const)
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    function assertEq(uint256 a, uint256 b, string memory err) internal pure {
        if (a != b) {
            revert(string(abi.encodePacked("assertEq(uint256) ", err)));
        }
    }

    function assertEq(address a, address b, string memory err) internal pure {
        if (a != b) {
            revert(string(abi.encodePacked("assertEq(address) ", err)));
        }
    }

    function assertEq(bool a, bool b, string memory err) internal pure {
        if (a != b) {
            revert(string(abi.encodePacked("assertEq(bool) ", err)));
        }
    }
}
