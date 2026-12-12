// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Test double for the Sepolia registry's USDTMock: anyone can mint, and an allowance that is not zero
///         must be reset to 0 before it can change.
contract MockOpenUSDT is ERC20("Mock USDT", "USDT") {
    error ResetAllowanceFirst();

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function approve(address spender, uint256 amount) public override returns (bool) {
        if (amount != 0 && allowance(msg.sender, spender) != 0) revert ResetAllowanceFirst();
        return super.approve(spender, amount);
    }
}
