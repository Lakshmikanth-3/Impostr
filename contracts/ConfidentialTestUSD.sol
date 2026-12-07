// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {ERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";

/// @title ConfidentialTestUSD (ctUSD)
/// @notice ERC-7984 confidential wrapper around TestUSD. Balances and transfer amounts are FHE-encrypted;
///         only the holder can decrypt their balance. Unwrap back to tUSD with `unwrap` + `finalizeUnwrap`.
contract ConfidentialTestUSD is ZamaEthereumConfig, ERC7984ERC20Wrapper {
    constructor(IERC20 underlying_)
        ERC7984("Confidential Test USD", "ctUSD", "")
        ERC7984ERC20Wrapper(underlying_)
    {}
}
