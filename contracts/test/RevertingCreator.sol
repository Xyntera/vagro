// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface ITokenFactory {
    function createToken(
        string calldata name_,
        string calldata symbol_,
        uint256 supply_,
        string calldata uri_
    ) external returns (address token, uint256 id);
}

interface IERC20Minimal {
    function transfer(address to, uint256 value) external returns (bool);
}

/// @notice Test-only: a creator that rejects every incoming call and every ETH transfer, to prove that a
///         token's 2% tax still pays such a creator and that holders' transfers still move.
contract RevertingCreator {
    receive() external payable {
        revert("no eth");
    }

    fallback() external payable {
        revert("no calls");
    }

    function createVia(
        address factory,
        string calldata name_,
        string calldata symbol_,
        uint256 supply_,
        string calldata uri_
    ) external returns (address token) {
        (token, ) = ITokenFactory(factory).createToken(name_, symbol_, supply_, uri_);
    }

    function move(address token, address to, uint256 amount) external returns (bool) {
        return IERC20Minimal(token).transfer(to, amount);
    }
}
