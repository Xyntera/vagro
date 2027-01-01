// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {VagroTaxToken} from "./VagroTaxToken.sol";

/// @notice Deploys VagroTaxToken contracts (2% transfer tax, all of it to the token's creator) and records what it made.
/// @dev No owner, no fee, no upgrade path. Each token is an independent contract; the list here is a
///      record of what was created, not a registry anyone must trust.
contract TaxTokenFactory {
    struct TokenRecord {
        address token;
        address creator;
        string name;
        string symbol;
        uint256 supply;
        string contractURI;
        uint256 createdAt;
    }

    TokenRecord[] private _records;
    mapping(address => uint256[]) private _idsOfCreator;

    event TokenCreated(
        uint256 indexed id,
        address indexed token,
        address indexed creator,
        string name,
        string symbol,
        uint256 supply,
        string contractURI
    );

    error EmptyName();
    error ZeroSupply();

    /// @notice Create a token. The whole supply is minted, untaxed, to the caller, who also becomes
    ///         the permanent recipient of the token's 2% transfer tax.
    function createToken(
        string calldata name_,
        string calldata symbol_,
        uint256 supply_,
        string calldata uri_
    ) external returns (address token, uint256 id) {
        if (bytes(name_).length == 0) revert EmptyName();
        if (supply_ == 0) revert ZeroSupply();

        token = address(new VagroTaxToken(name_, symbol_, supply_, uri_, msg.sender));

        id = _records.length;
        _records.push(
            TokenRecord({
                token: token,
                creator: msg.sender,
                name: name_,
                symbol: symbol_,
                supply: supply_,
                contractURI: uri_,
                createdAt: block.timestamp
            })
        );
        _idsOfCreator[msg.sender].push(id);

        emit TokenCreated(id, token, msg.sender, name_, symbol_, supply_, uri_);
    }

    function tokenCount() external view returns (uint256) {
        return _records.length;
    }

    function tokenAt(uint256 id) external view returns (TokenRecord memory) {
        return _records[id];
    }

    function allTokens() external view returns (TokenRecord[] memory) {
        return _records;
    }

    function idsOfCreator(address creator) external view returns (uint256[] memory) {
        return _idsOfCreator[creator];
    }

    function tokenCountOf(address creator) external view returns (uint256) {
        return _idsOfCreator[creator].length;
    }
}
