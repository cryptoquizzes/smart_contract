// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {CryptoQuizzes} from "./CryptoQuizzes.sol";

contract CryptoQuizzesV2 is CryptoQuizzes {
    function version() external pure returns (string memory) {
        return "v2";
    }
}
