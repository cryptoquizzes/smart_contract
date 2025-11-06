// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract TestERC20FeeOnTransfer is ERC20 {
    uint8 private immutable _decimals;
    uint256 public feeBps;
    address public feeSink;

    constructor(string memory name_, string memory symbol_, uint8 decimals_, uint256 feeBps_, address feeSink_) ERC20(name_, symbol_) {
        _decimals = decimals_;
        feeBps = feeBps_;
        feeSink = feeSink_;
    }

    function decimals() public view override returns (uint8) {
        return _decimals;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 amount) internal override {
        // Only take fee on normal transfers (not mint/burn)
        if (from != address(0) && to != address(0) && feeBps > 0) {
            uint256 fee = (amount * feeBps) / 10000;
            uint256 out = amount - fee;
            if (fee > 0) {
                super._update(from, feeSink, fee);
            }
            super._update(from, to, out);
        } else {
            super._update(from, to, amount);
        }
    }
}
