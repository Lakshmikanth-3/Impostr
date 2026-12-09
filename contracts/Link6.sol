// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @notice Aave's public Sepolia faucet for its test tokens.
interface IAaveFaucet {
    function mint(address token, address to, uint256 amount) external returns (uint256);
}

/// @title Link6
/// @notice Aave's Sepolia test LINK with 6 decimals instead of 18. Every LINK6 is backed by exactly
///         1e12 wei of LINK held by this contract, and can be wrapped or unwrapped at any time.
///         ImposterGame and its ERC-7984 payouts work in 6-decimal units, so this keeps 18-decimal LINK
///         from overflowing encrypted 64-bit amounts.
contract Link6 is ERC20 {
    using SafeERC20 for IERC20;

    uint256 public constant SCALE = 1e12;
    uint256 public constant FAUCET_AMOUNT = 1_000 * 1e6;

    IERC20 public immutable link;
    IAaveFaucet public immutable aaveFaucet;

    constructor(IERC20 link_, IAaveFaucet aaveFaucet_) ERC20("Aave test LINK (6 decimals)", "LINK6") {
        link = link_;
        aaveFaucet = aaveFaucet_;
    }

    function decimals() public pure override returns (uint8) { return 6; }

    /// @notice Lock `amount * 1e12` LINK and receive `amount` LINK6.
    function wrap(uint256 amount) external {
        link.safeTransferFrom(msg.sender, address(this), amount * SCALE);
        _mint(msg.sender, amount);
    }

    /// @notice Burn `amount` LINK6 and receive `amount * 1e12` LINK.
    function unwrap(uint256 amount) external {
        _burn(msg.sender, amount);
        link.safeTransfer(msg.sender, amount * SCALE);
    }

    /// @notice 1,000 test LINK6, minted from Aave's public faucet in one transaction. Testnet only.
    function faucet() external {
        aaveFaucet.mint(address(link), address(this), FAUCET_AMOUNT * SCALE);
        _mint(msg.sender, FAUCET_AMOUNT);
    }
}
