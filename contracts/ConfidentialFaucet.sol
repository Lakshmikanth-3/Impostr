// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

interface IMintable {
    function mint(address to, uint256 amount) external;
}

/// @title ConfidentialFaucet
/// @notice Hands out free confidential test tokens in one transaction: mints the public test token (whose mint is
///         open to anyone) and wraps it straight into the recipient's encrypted ERC-7984 balance.
contract ConfidentialFaucet {
    uint256 public constant AMOUNT = 1_000e6;
    IERC7984ERC20Wrapper public immutable cToken;
    address private immutable token;

    constructor(IERC7984ERC20Wrapper cToken_) {
        cToken = cToken_;
        token = cToken_.underlying();
        SafeERC20.forceApprove(IERC20(token), address(cToken_), type(uint256).max);
    }

    /// @notice Sends `AMOUNT` confidential test tokens to `to`.
    function claim(address to) external {
        IMintable(token).mint(address(this), AMOUNT);
        cToken.wrap(to, AMOUNT);
    }
}
