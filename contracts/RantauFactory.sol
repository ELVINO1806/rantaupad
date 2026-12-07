// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./RantauCollection.sol";

/// @title RantauFactory
/// @notice Factory for the RantauPad NFT market (GIWA Sepolia). Anyone can
///         submit their own NFT collection with a single transaction: the
///         factory deploys a fresh RantauCollection with the caller as its
///         creator and lists it here for the market page to read.
/// @dev The factory has NO owner and NO privileged functions. Once deployed it
///      cannot be paused, upgraded or censored by anyone.
contract RantauFactory {
    event CollectionCreated(address collection, address creator, string name);

    address[] private _collections;

    /// @notice Deploy a new collection and list it in the market.
    /// @param name_ Collection name (e.g. "Rantau Sailors").
    /// @param symbol_ Collection symbol (e.g. "SAIL").
    /// @param collectionMetadataURI_ URL of the collection metadata JSON
    ///        (name / description / image) that tokenURI() will return.
    /// @param maxSupply_ Hard cap of tokens that can ever be minted (> 0).
    /// @param mintPrice_ Exact mint price in wei (0 = free mint). Proceeds
    ///        accumulate in the collection and can be withdrawn by its creator.
    /// @return collection Address of the newly deployed collection.
    function createCollection(
        string memory name_,
        string memory symbol_,
        string memory collectionMetadataURI_,
        uint256 maxSupply_,
        uint256 mintPrice_
    ) external returns (address collection) {
        RantauCollection created = new RantauCollection(
            name_,
            symbol_,
            collectionMetadataURI_,
            maxSupply_,
            mintPrice_,
            msg.sender
        );
        collection = address(created);
        _collections.push(collection);
        emit CollectionCreated(collection, msg.sender, name_);
    }

    /// @notice All collections ever created through this factory, in order.
    function getCollections() external view returns (address[] memory) {
        return _collections;
    }

    /// @notice How many collections have been created so far.
    function collectionCount() external view returns (uint256) {
        return _collections.length;
    }
}
