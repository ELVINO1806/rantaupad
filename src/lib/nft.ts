// RantauPad NFT market — RantauFactory + RantauCollection integration.
//
// The factory (contracts/RantauFactory.sol) has NO owner and NO privileged
// functions: anyone can deploy their own ERC-721 collection with one
// createCollection() call and it is listed here automatically. Each
// collection (contracts/RantauCollection.sol) is a minimal hand-written
// ERC-721 whose tokenURI() returns ONE shared collection metadata JSON
// (name / description / image) for every token — no per-token images, no
// on-chain royalties. All reads go through the same paced public client as
// the rest of the app (lib/ammora.ts -> lib/rpcQueue.ts).
import { parseAbi, type Address, type Hex } from 'viem';
import { publicClient } from './ammora';

export const NFT_FACTORY = '0x4046724c0203D80b6038A41681ed15F6D5601797' as Address;
export const NFT_FACTORY_DEPLOY_TX = '0xcfcf139439e2bf6ef39e240907a3697ff68d04a825ea80c5a490f17204fadf79' as Hex;

export const GENESIS_COLLECTION = '0x7912cAD84828cef61eaf24A4165dc2c6CEb9082d' as Address;
export const GENESIS_CREATE_TX = '0x56ec8ba5c87bdb4972238fd4ee880ac8b12a1547a1b9a3644f72d1d070c1926d' as Hex;
export const GENESIS_MINT1_TX = '0x05dd56bfab5b62a532628d5cee205c744a241d9ba665556039ceff8dbfc133ed' as Hex;
export const GENESIS_METADATA_URI = 'https://elvino1806.github.io/rantaupad/metadata/sailors.json';

export const nftFactoryAbi = parseAbi([
  'function getCollections() view returns (address[])',
  'function collectionCount() view returns (uint256)',
  'function createCollection(string name_, string symbol_, string collectionMetadataURI_, uint256 maxSupply_, uint256 mintPrice_) returns (address)',
  'event CollectionCreated(address collection, address creator, string name)',
]);

export const nftCollectionAbi = parseAbi([
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function creator() view returns (address)',
  'function maxSupply() view returns (uint256)',
  'function mintPrice() view returns (uint256)',
  'function totalMinted() view returns (uint256)',
  'function collectionMetadataURI() view returns (string)',
  'function mint() payable returns (uint256)',
]);

/** WETH (canonical 0x4200…0006) wrap/unwrap surface — deposit/withdraw are not in the plain ERC-20 ABI. */
export const wethWrapAbi = parseAbi([
  'function deposit() payable',
  'function withdraw(uint256 wad)',
  'function balanceOf(address owner) view returns (uint256)',
]);

export interface NftCollection {
  address: Address;
  name: string;
  symbol: string;
  creator: Address;
  maxSupply: bigint;
  mintPrice: bigint; // wei; 0 = free mint
  totalMinted: bigint;
  metadataURI: string;
  genesis: boolean;
}

export function isGenesisCollection(address: string): boolean {
  return address.toLowerCase() === GENESIS_COLLECTION.toLowerCase();
}

/** All collection addresses ever created through the factory, in creation order. */
export async function loadCollectionAddresses(): Promise<readonly Address[]> {
  return publicClient.readContract({
    address: NFT_FACTORY,
    abi: nftFactoryAbi,
    functionName: 'getCollections',
  });
}

/** One collection's on-chain parameters. The metadata JSON itself is resolved separately (lib/metadata.ts). */
export async function loadCollection(address: Address): Promise<NftCollection> {
  const [name, symbol, creator, maxSupply, mintPrice, totalMinted, metadataURI] = await Promise.all([
    publicClient.readContract({ address, abi: nftCollectionAbi, functionName: 'name' }),
    publicClient.readContract({ address, abi: nftCollectionAbi, functionName: 'symbol' }),
    publicClient.readContract({ address, abi: nftCollectionAbi, functionName: 'creator' }),
    publicClient.readContract({ address, abi: nftCollectionAbi, functionName: 'maxSupply' }),
    publicClient.readContract({ address, abi: nftCollectionAbi, functionName: 'mintPrice' }),
    publicClient.readContract({ address, abi: nftCollectionAbi, functionName: 'totalMinted' }),
    publicClient.readContract({ address, abi: nftCollectionAbi, functionName: 'collectionMetadataURI' }),
  ]);
  return {
    address, name, symbol, creator, maxSupply, mintPrice, totalMinted, metadataURI,
    genesis: isGenesisCollection(address),
  };
}

/** Re-read only the minted counter (after a mint, to refresh one card cheaply). */
export async function loadTotalMinted(address: Address): Promise<bigint> {
  return publicClient.readContract({ address, abi: nftCollectionAbi, functionName: 'totalMinted' });
}
