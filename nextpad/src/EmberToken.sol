// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title EmberToken
/// @notice The token every Ember launch creates: OpenZeppelin v5 ERC-20, fixed supply minted once at
/// construction, ERC-7572 `contractURI`, and nothing else. No owner, no mint after deploy, no pause,
/// no blacklist, no upgrade path.
/// @dev The optional transfer tax is fixed at deploy in the immutable `taxBps` and paid to the immutable
/// `taxRecipient`. It is charged on transfers only - never on the constructor mint, never on a burn.
/// Transfers to or from the v4 PoolManager and the Ember locker are exempt: the pool settles exact
/// amounts (a taxed settle would revert and make every sell fail), so trading against the pool is not
/// taxed. Every other transfer pays.
contract EmberToken is ERC20 {
    /// @notice ERC-7572 metadata link: logo, description, links.
    string public contractURI;

    /// @notice Tax in basis points, fixed forever. 0 means a plain token.
    uint16 public immutable taxBps;
    /// @notice Where the tax goes, fixed forever.
    address public immutable taxRecipient;
    /// @notice The Uniswap v4 PoolManager, exempt so the pool can settle exact amounts.
    address public immutable poolManager;
    /// @notice The Ember locker that holds the launch position, exempt so the seed lands whole.
    address public immutable locker;

    uint16 private constant MAX_TAX_BPS = 1000; // 10%

    event TransferTax(address indexed from, address indexed to, uint256 amount);

    error TaxTooHigh(uint16 taxBps);
    error ZeroTaxRecipient();
    error ZeroSupply();

    constructor(
        string memory name_,
        string memory symbol_,
        uint256 supply_,
        string memory contractURI_,
        uint16 taxBps_,
        address taxRecipient_,
        address poolManager_,
        address locker_
    ) ERC20(name_, symbol_) {
        if (supply_ == 0) revert ZeroSupply();
        if (taxBps_ > MAX_TAX_BPS) revert TaxTooHigh(taxBps_);
        if (taxBps_ != 0 && taxRecipient_ == address(0)) revert ZeroTaxRecipient();

        contractURI = contractURI_;
        taxBps = taxBps_;
        taxRecipient = taxRecipient_;
        poolManager = poolManager_;
        locker = locker_;

        _mint(msg.sender, supply_);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (
            taxBps == 0 || from == address(0) || to == address(0) || from == poolManager || to == poolManager
                || from == locker || to == locker
        ) {
            super._update(from, to, value);
            return;
        }

        uint256 fee = (value * taxBps) / 10_000;
        if (fee == 0) {
            super._update(from, to, value);
            return;
        }

        super._update(from, taxRecipient, fee);
        super._update(from, to, value - fee);
        emit TransferTax(from, to, fee);
    }
}
