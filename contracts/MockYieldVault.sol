// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @title MockYieldVault
/// @notice ERC-4626 vault whose assets grow linearly at a fixed (accelerated, testnet-only) rate.
/// @dev Yield is paid out of a reserve: any tokens held by the vault above `accounted`.
///      Deposits accrue for at most `ACCRUAL_WINDOW` after the latest deposit, so a room nobody finishes
///      cannot keep compounding and drain the reserve. Once the last share is redeemed, the rounding
///      remainder goes back to the reserve; left in place it would compound and make later stakes round
///      down to fewer shares than they are worth.
contract MockYieldVault is ERC4626 {
    /// @notice How long deposits keep earning after the latest deposit. Enough for a normal round; a slower one just stops earning.
    uint256 public constant ACCRUAL_WINDOW = 20 minutes;
    /// @notice Yield per second, as a fraction of deposits scaled by 1e18.
    uint256 public immutable ratePerSecondWad;
    /// @notice Assets owed to share holders as of `lastUpdate`.
    uint256 public accounted;
    uint256 public lastUpdate;
    uint256 public lastDeposit;

    constructor(IERC20 asset_, uint256 ratePerSecondWad_)
        ERC4626(asset_)
        ERC20("Mock Yield Vault", "myvUSD")
    {
        ratePerSecondWad = ratePerSecondWad_;
        lastUpdate = block.timestamp;
    }

    function _pending() internal view returns (uint256) {
        uint256 end = Math.min(block.timestamp, lastDeposit + ACCRUAL_WINDOW);
        if (end <= lastUpdate) return 0;
        uint256 owed = (accounted * ratePerSecondWad * (end - lastUpdate)) / 1e18;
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
        lastDeposit = block.timestamp;
    }

    function _withdraw(address caller, address receiver, address owner, uint256 assets, uint256 shares)
        internal
        override
    {
        _accrue();
        accounted -= assets;
        super._withdraw(caller, receiver, owner, assets, shares);
        if (totalSupply() == 0) accounted = 0;
    }

    /// @dev Six extra share decimals keep share rounding far below one token unit.
    function _decimalsOffset() internal pure override returns (uint8) {
        return 6;
    }

    /// @notice Bring `accounted` up to date before share math in deposit/redeem.
    function poke() external {
        _accrue();
    }
}
