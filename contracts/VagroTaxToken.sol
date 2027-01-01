// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Fixed-supply ERC-20 with an ERC-7572 contractURI and a 2% tax on every transfer.
/// @dev No owner, no mint after construction, no pause, no proxy, no upgrade path.
///      The whole supply is minted once, at construction, to `recipient`, and that mint is untaxed.
///      Every later transfer of `value` moves `value - taxOn(value)` to the recipient and
///      `taxOn(value)` to `creator`, the address that created the token. `creator` is immutable:
///      the tax destination cannot be changed or redirected by anyone.
///      The tax is an internal balance update, never an external call, so a creator contract that
///      rejects calls or ETH cannot block a transfer.
contract VagroTaxToken is ERC20 {
    /// @notice Tax on every transfer, in basis points of the amount moved. 200 = 2%.
    uint256 public constant TAX_BPS = 200;
    uint256 public constant BPS_DENOMINATOR = 10_000;

    /// @notice ERC-7572 link to the logo, description and links.
    string public contractURI;

    /// @notice The address that created the token, and the only recipient of the transfer tax.
    address public immutable creator;

    constructor(
        string memory name_,
        string memory symbol_,
        uint256 supply_,
        string memory uri_,
        address recipient
    ) ERC20(name_, symbol_) {
        require(recipient != address(0), "creator is zero");
        creator = recipient;
        contractURI = uri_;
        _mint(recipient, supply_);
    }

    /// @notice The tax charged on a transfer of `value`: value * 2%, rounded down.
    /// @dev A caller must read received = value - taxOn(value). Received is never equal to value.
    function taxOn(uint256 value) public pure returns (uint256) {
        return (value * TAX_BPS) / BPS_DENOMINATOR;
    }

    function _update(address from, address to, uint256 value) internal override {
        // Mint and burn are not transfers: no tax.
        if (from == address(0) || to == address(0)) {
            super._update(from, to, value);
            return;
        }
        uint256 tax = taxOn(value);
        if (tax == 0) {
            super._update(from, to, value);
            return;
        }
        super._update(from, creator, tax);
        super._update(from, to, value - tax);
    }
}
