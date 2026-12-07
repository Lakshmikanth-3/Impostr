// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @title MockYieldVault
/// @notice ERC-4626 vault whose assets grow linearly at a fixed (accelerated, testnet-only) rate.
/// @dev Yield is paid out of a reserve: any tokens held by the vault above `accounted`.
contract MockYieldVault is ERC4626 {
    /// @notice Yield per second, as a fraction of deposits scaled by 1e18.
    uint256 public immutable ratePerSecondWad;
    /// @notice Assets owed to share holders as of `lastUpdate`.
    uint256 public accounted;
    uint256 public lastUpdate;

    constructor(IERC20 asset_, uint256 ratePerSecondWad_)
        ERC4626(asset_)
        ERC20("Mock Yield Vault", "myvUSD")
    {
        ratePerSecondWad = ratePerSecondWad_;
        lastUpdate = block.timestamp;
    }

    function _pending() internal view returns (uint256) {
        uint256 owed = (accounted * ratePerSecondWad * (block.timestamp - lastUpdate)) / 1e18;
        uint256 bal = IERC20(asset()).balanceOf(address(this));
        uint256 reserve = bal > accounted ? bal - accounted : 0;
        return owed < reserve ? owed : reserve;
    }

    function _accrue() internal {
        accounted += _pending();
        lastUpdate = block.timestamp;
    }

    /// @inheritdoc ERC4626
    function totalAssets() public view override returns (uint256) {
        return accounted + _pending();
    }

    function _deposit(address caller, address receiver, uint256 assets, uint256 shares) internal override {
        _accrue();
        super._deposit(caller, receiver, assets, shares);
        accounted += assets;
    }

    function _withdraw(address caller, address receiver, address owner, uint256 assets, uint256 shares)
        internal
        override
    {
        _accrue();
        accounted -= assets;
        super._withdraw(caller, receiver, owner, assets, shares);
    }

    /// @notice Bring `accounted` up to date before share math in deposit/redeem.
    function poke() external {
        _accrue();
    }
}
