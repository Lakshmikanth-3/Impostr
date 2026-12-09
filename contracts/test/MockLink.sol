// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Test-only 18-decimal token standing in for Aave's Sepolia LINK.
contract MockLink is ERC20 {
    constructor() ERC20("Mock LINK", "mLINK") {}
    function mint(address to, uint256 a) external { _mint(to, a); }
}

/// @notice Test-only stand-in for Aave's Sepolia faucet.
contract MockAaveFaucet {
    function mint(address token, address to, uint256 amount) external returns (uint256) {
        MockLink(token).mint(to, amount);
        return amount;
    }
}
