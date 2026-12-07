// ============================================================
// RantauFactory.sol — FLATTENED single file for Remix.
// Contains RantauCollection + RantauFactory in one file.
// Deploy the RantauFactory contract from this file.
// Source of truth: contracts/RantauCollection.sol and
// contracts/RantauFactory.sol in this repository.
// ============================================================
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title RantauCollection
/// @notice A single NFT collection for the RantauPad NFT market (GIWA Sepolia).
///         Minimal hand-written ERC-721: no external dependencies, so the file
///         can be pasted into Remix as-is.
/// @dev Metadata model (honest simplification): every token in a collection
///      returns the SAME collection metadata JSON from tokenURI(). That JSON
///      carries the collection name, description and image. There are no
///      per-token images or on-chain royalties in this version.
contract RantauCollection {
    // ---------------------------------------------------------------- ERC-721 events
    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    event Approval(address indexed owner, address indexed approved, uint256 indexed tokenId);
    event ApprovalForAll(address indexed owner, address indexed operator, bool approved);

    // ---------------------------------------------------------------- Collection events
    event Mint(address indexed minter, uint256 indexed tokenId);
    event Withdraw(address indexed creator, uint256 amount);

    // ---------------------------------------------------------------- Collection parameters
    string public name;
    string public symbol;

    /// @notice URL of the single collection metadata JSON returned by tokenURI().
    string public collectionMetadataURI;

    /// @notice Hard cap on how many tokens can ever be minted.
    uint256 public immutable maxSupply;

    /// @notice Exact price in wei that mint() requires (0 = free mint).
    uint256 public immutable mintPrice;

    /// @notice The wallet that created this collection via the factory.
    ///         Only the creator can withdraw accumulated mint proceeds.
    address public immutable creator;

    /// @notice How many tokens have been minted so far. Token ids start at 1.
    uint256 public totalMinted;

    // ---------------------------------------------------------------- ERC-721 storage
    mapping(uint256 => address) private _owners;
    mapping(address => uint256) private _balances;
    mapping(uint256 => address) private _tokenApprovals;
    mapping(address => mapping(address => bool)) private _operatorApprovals;

    constructor(
        string memory name_,
        string memory symbol_,
        string memory collectionMetadataURI_,
        uint256 maxSupply_,
        uint256 mintPrice_,
        address creator_
    ) {
        require(maxSupply_ > 0, "maxSupply is zero");
        require(creator_ != address(0), "creator is zero address");
        name = name_;
        symbol = symbol_;
        collectionMetadataURI = collectionMetadataURI_;
        maxSupply = maxSupply_;
        mintPrice = mintPrice_;
        creator = creator_;
    }

    // ---------------------------------------------------------------- Minting
    /// @notice Mint one token to the caller.
    /// @dev Requires the exact mint price (msg.value == mintPrice) and a
    ///      remaining supply. All state changes happen before any external
    ///      interaction; mint() performs no external calls at all (plain mint,
    ///      no onERC721Received callback).
    function mint() external payable returns (uint256 tokenId) {
        require(msg.value == mintPrice, "wrong mint price");
        require(totalMinted < maxSupply, "sold out");

        tokenId = totalMinted + 1;
        totalMinted = tokenId;
        _owners[tokenId] = msg.sender;
        _balances[msg.sender] += 1;

        emit Transfer(address(0), msg.sender, tokenId);
        emit Mint(msg.sender, tokenId);
    }

    // ---------------------------------------------------------------- Creator proceeds
    /// @notice Withdraw the whole contract balance (accumulated mint payments)
    ///         to the collection creator. Creator only.
    function withdraw() external {
        require(msg.sender == creator, "only creator");
        uint256 amount = address(this).balance;
        require(amount > 0, "nothing to withdraw");
        (bool ok, ) = creator.call{value: amount}("");
        require(ok, "withdraw failed");
        emit Withdraw(creator, amount);
    }

    // ---------------------------------------------------------------- ERC-721 metadata
    /// @notice Returns the single collection metadata JSON URL for every token.
    function tokenURI(uint256 tokenId) external view returns (string memory) {
        require(_exists(tokenId), "token does not exist");
        return collectionMetadataURI;
    }

    // ---------------------------------------------------------------- ERC-721 core
    function balanceOf(address owner) external view returns (uint256) {
        require(owner != address(0), "zero address");
        return _balances[owner];
    }

    function ownerOf(uint256 tokenId) public view returns (address) {
        address owner = _owners[tokenId];
        require(owner != address(0), "token does not exist");
        return owner;
    }

    function approve(address approved, uint256 tokenId) external {
        address owner = ownerOf(tokenId);
        require(msg.sender == owner || _operatorApprovals[owner][msg.sender], "not authorized");
        _tokenApprovals[tokenId] = approved;
        emit Approval(owner, approved, tokenId);
    }

    function getApproved(uint256 tokenId) external view returns (address) {
        require(_exists(tokenId), "token does not exist");
        return _tokenApprovals[tokenId];
    }

    function setApprovalForAll(address operator, bool approved) external {
        _operatorApprovals[msg.sender][operator] = approved;
        emit ApprovalForAll(msg.sender, operator, approved);
    }

    function isApprovedForAll(address owner, address operator) external view returns (bool) {
        return _operatorApprovals[owner][operator];
    }

    function transferFrom(address from, address to, uint256 tokenId) public {
        require(_isApprovedOrOwner(msg.sender, tokenId), "not authorized");
        require(ownerOf(tokenId) == from, "from is not owner");
        require(to != address(0), "to is zero address");

        delete _tokenApprovals[tokenId];
        _balances[from] -= 1;
        _balances[to] += 1;
        _owners[tokenId] = to;

        emit Transfer(from, to, tokenId);
    }

    function safeTransferFrom(address from, address to, uint256 tokenId) external {
        safeTransferFrom(from, to, tokenId, "");
    }

    function safeTransferFrom(address from, address to, uint256 tokenId, bytes memory data) public {
        transferFrom(from, to, tokenId);
        require(_checkOnERC721Received(from, to, tokenId, data), "receiver cannot handle ERC721");
    }

    // ---------------------------------------------------------------- ERC-165
    function supportsInterface(bytes4 interfaceId) external pure returns (bool) {
        return
            interfaceId == 0x01ffc9a7 || // ERC-165
            interfaceId == 0x80ac58cd || // ERC-721
            interfaceId == 0x5b5e139f; // ERC-721 metadata
    }

    // ---------------------------------------------------------------- Internals
    function _exists(uint256 tokenId) internal view returns (bool) {
        return _owners[tokenId] != address(0);
    }

    function _isApprovedOrOwner(address spender, uint256 tokenId) internal view returns (bool) {
        address owner = ownerOf(tokenId);
        return spender == owner ||
            _tokenApprovals[tokenId] == spender ||
            _operatorApprovals[owner][spender];
    }

    function _checkOnERC721Received(
        address from,
        address to,
        uint256 tokenId,
        bytes memory data
    ) private returns (bool) {
        if (to.code.length == 0) return true;
        try IERC721Receiver(to).onERC721Received(msg.sender, from, tokenId, data) returns (bytes4 retval) {
            return retval == IERC721Receiver.onERC721Received.selector;
        } catch {
            return false;
        }
    }
}

interface IERC721Receiver {
    function onERC721Received(
        address operator,
        address from,
        uint256 tokenId,
        bytes calldata data
    ) external returns (bytes4);
}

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
