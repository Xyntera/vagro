// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Fixed-supply ERC-20 with an ERC-7572 contractURI.
/// @dev No owner, no mint after construction, no pause, no transfer tax, no proxy.
///      The whole supply is minted once, at construction, to `recipient`.
contract VagroToken is ERC20 {
    /// @notice ERC-7572 link to the logo, description and links.
    string public contractURI;

    constructor(
        string memory name_,
        string memory symbol_,
        uint256 supply_,
        string memory uri_,
        address recipient
    ) ERC20(name_, symbol_) {
        require(recipient != address(0), "recipient is zero");
        contractURI = uri_;
        _mint(recipient, supply_);
    }
}
