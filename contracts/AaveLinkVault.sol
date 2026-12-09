// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20, ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IAavePool} from "./AaveYieldVault.sol";
import {Link6} from "./Link6.sol";

/// @title AaveLinkVault
/// @notice ERC-4626 vault over LINK6 that lends every deposit to Aave V3 as LINK, so stakes earn real
///         Aave interest. totalAssets() is the vault's aLINK balance in 6-decimal units (rounded down).
///         Aave's Sepolia stablecoins are over their supply caps, so LINK is the asset that still accepts deposits.
///         If Aave is short of cash, withdrawals revert and can simply be retried later: nothing is lost.
contract AaveLinkVault is ERC4626 {
    using SafeERC20 for IERC20;

    IAavePool public immutable pool;
    IERC20 public immutable aLink;
    IERC20 public immutable link;
    uint256 private constant SCALE = 1e12;

    constructor(Link6 link6_, IAavePool pool_, IERC20 aLink_)
        ERC20("Imposter Yield Aave LINK Vault", "iyALINK")
        ERC4626(link6_)
    {
        pool = pool_;
        aLink = aLink_;
        link = link6_.link();
        link.forceApprove(address(pool_), type(uint256).max);
        link.forceApprove(address(link6_), type(uint256).max);
    }

    function totalAssets() public view override returns (uint256) {
        return aLink.balanceOf(address(this)) / SCALE;
    }

    function _deposit(address caller, address receiver, uint256 assets, uint256 shares) internal override {
        super._deposit(caller, receiver, assets, shares);
        Link6(asset()).unwrap(assets);
        pool.supply(address(link), assets * SCALE, address(this), 0);
    }

    function _withdraw(address caller, address receiver, address owner, uint256 assets, uint256 shares) internal override {
        pool.withdraw(address(link), assets * SCALE, address(this));
        Link6(asset()).wrap(assets);
        super._withdraw(caller, receiver, owner, assets, shares);
    }
}
