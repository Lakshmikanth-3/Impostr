// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20, IERC20Metadata, ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @notice The two Aave V3 Pool functions this vault needs.
interface IAavePool {
    function supply(address asset, uint256 amount, address onBehalfOf, uint16 referralCode) external;
    function withdraw(address asset, uint256 amount, address to) external returns (uint256);
}

/// @title AaveYieldVault
/// @notice ERC-4626 vault that lends every deposit to Aave V3, so stakes earn real lending interest.
///         totalAssets() is the vault's aToken balance, which Aave grows as borrowers pay interest.
///         If Aave is short of cash, withdrawals revert and can simply be retried later: nothing is lost.
contract AaveYieldVault is ERC4626 {
    using SafeERC20 for IERC20;

    IAavePool public immutable pool;
    IERC20 public immutable aToken;

    constructor(IERC20Metadata asset_, IAavePool pool_, IERC20 aToken_)
        ERC20("Imposter Yield Aave Vault", "iyAAVE")
        ERC4626(asset_)
    {
        pool = pool_;
        aToken = aToken_;
        IERC20(address(asset_)).forceApprove(address(pool_), type(uint256).max);
    }

    function totalAssets() public view override returns (uint256) {
        return aToken.balanceOf(address(this));
    }

    function _deposit(address caller, address receiver, uint256 assets, uint256 shares) internal override {
        super._deposit(caller, receiver, assets, shares);
        pool.supply(asset(), assets, address(this), 0);
    }

    function _withdraw(address caller, address receiver, address owner, uint256 assets, uint256 shares) internal override {
        pool.withdraw(asset(), assets, address(this));
        super._withdraw(caller, receiver, owner, assets, shares);
    }
}
