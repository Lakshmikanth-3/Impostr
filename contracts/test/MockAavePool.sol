// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @notice Test-only aToken: a plain balance the mock pool mints and burns.
error OnlyPool();
error NoCash();

contract MockAToken is ERC20 {
    address public immutable pool;
    constructor() ERC20("Mock aUSDC", "maUSDC") { pool = msg.sender; }
    function decimals() public pure override returns (uint8) { return 6; }
    function mint(address to, uint256 a) external { if (msg.sender != pool) revert OnlyPool(); _mint(to, a); }
    function burn(address from, uint256 a) external { if (msg.sender != pool) revert OnlyPool(); _burn(from, a); }
}

/// @notice Test-only stand-in for the Aave V3 Pool. `accrue` simulates interest; `setCash` simulates
///         a market with too little cash to repay withdrawals.
contract MockAavePool {
    IERC20 public immutable asset;
    MockAToken public immutable aToken;
    bool public cashShort;

    constructor(IERC20 asset_) { asset = asset_; aToken = new MockAToken(); }

    function supply(address, uint256 amount, address onBehalfOf, uint16) external {
        asset.transferFrom(msg.sender, address(this), amount);
        aToken.mint(onBehalfOf, amount);
    }

    function withdraw(address, uint256 amount, address to) external returns (uint256) {
        if (cashShort) revert NoCash();
        aToken.burn(msg.sender, amount);
        asset.transfer(to, amount);
        return amount;
    }

    /// @dev Interest: credit `holder` with extra aTokens backed by `amount` of asset sent in by the caller.
    function accrue(address holder, uint256 amount) external {
        asset.transferFrom(msg.sender, address(this), amount);
        aToken.mint(holder, amount);
    }

    function setCashShort(bool v) external { cashShort = v; }
}
