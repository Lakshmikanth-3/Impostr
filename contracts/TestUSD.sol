// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title TestUSD
/// @notice 6-decimal test stablecoin with a public faucet, for Sepolia demos only.
contract TestUSD is ERC20, Ownable {
    uint256 public constant FAUCET_AMOUNT = 1_000e6;

    constructor() ERC20("Test USD", "tUSD") Ownable(msg.sender) {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    /// @notice Mints 1,000 tUSD to the caller.
    function faucet() external {
        _mint(msg.sender, FAUCET_AMOUNT);
    }

    /// @notice Owner mint, used to fund the mock vault's yield reserve.
    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }
}
