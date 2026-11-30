// RantauPad — Ammora SDK integration layer (GIWA Sepolia, chain 91342, auto-route).
// All execution-critical values stay bigint end to end. No float conversion for money.
import {
  createPublicClient,
  custom,
  parseAbiItem,
  erc20Abi,
  formatUnits,
  type Address,
  type Hex,
} from 'viem';
import { queuedRpcRequest } from './rpcQueue';
import {
  giwaSepoliaAutoRouteDeployment,
  verifyAmmoraV4CoreAtBlock,
  getAmmoraV4PredictedLaunchAtBlock,
  ammoraLaunchConfigRegistryV4Abi,
  ammoraLaunchFactoryV4Abi,
  ammoraLaunchPoolV4Abi,
} from '@ammora-protocol/sdk';

export const CHAIN_ID = 91342;
export const RPC_URL = 'https://sepolia-rpc.giwa.io';
export const EXPLORER = 'https://sepolia-explorer.giwa.io';
export const SDK_VERSION = '0.3.9';
export const GENERATION = 'auto-route';

export const giwaSepolia = {
  id: CHAIN_ID,
  name: 'GIWA Sepolia',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
  blockExplorers: { default: { name: 'GIWA Explorer', url: EXPLORER } },
} as const;

export const deployment = giwaSepoliaAutoRouteDeployment;
export const LAUNCH = deployment.contracts.launch;
export const FACTORY = LAUNCH.factory as Address;
export const REGISTRY = LAUNCH.configRegistry as Address;
export const WETH = deployment.contracts.tokens.wrappedNative as Address;
export const ZERO = '0x0000000000000000000000000000000000000000' as Address;

export const SITE_URL = 'https://elvino1806.github.io/rantaupad';
export const RANTAU = {
  name: 'RANTAU',
  symbol: 'RTU',
  token: '0x065Cb02B6D3Ea8cb77a1aC201709B56DaBb60DD3' as Address,
  curve: '0xcBeB6A0D5ab4E09d6880c10f0C7362e8AA3B8C89' as Address,
  creator: '0xd4862fc3c5f156791d48f2d5e90923c2eca0f1a2' as Address,
  launchBlock: 42664943n,
  launchTx: '0x8fcf90a8c39874ace54ba93c53f41dbf6e4bfeefdf8e02e9065ad5def09f412f' as Hex,
  metadataURI: `${SITE_URL}/metadata/rtu.json`,
  imageURI: `${SITE_URL}/tokens/rtu.png`,
  imagePath: 'tokens/rtu.png',
} as const;

// Hard-blocked Config (docs graduation-readiness notice): can sell all base
// inventory and fail migration. Never use for new launches, even if enabled.
export const BLOCKED_CONFIG = {
  registry: '0x6d043014972b87406C4757a5f2d655A24e0b0aF9' as Address,
  configId: 6n,
  configHash: '0x6048908774397e0691bb0e19f72dabb790eb0d892d6081d3622b39e7f738e667' as Hex,
};

export function isBlockedConfig(configId: bigint, configHash?: Hex): boolean {
  if (REGISTRY.toLowerCase() === BLOCKED_CONFIG.registry.toLowerCase() && configId === BLOCKED_CONFIG.configId) return true;
  if (configHash && configHash.toLowerCase() === BLOCKED_CONFIG.configHash.toLowerCase()) return true;
  return false;
}

// Every public read goes through the paced queue in lib/rpcQueue.ts
// (max 2 in flight, ~700ms between starts, 429 backoff) — the public GIWA
// RPC rate-limits parallel bursts, which is what killed the v2 live panel.
export const publicClient = createPublicClient({
  chain: giwaSepolia,
  transport: custom({ request: queuedRpcRequest } as never),
});

export interface DeploymentStatus {
  chainId: number;
  block: bigint;
  slot: string;
  sourceCommit: string;
  factory: Address;
  registry: Address;
  firstBuyExecutor: Address;
  graduationAdapter: Address;
  feePolicy: Address;
  weth: Address;
  startBlock: bigint;
  coreVerified: boolean;
  coreError?: string;
  nextConfigId: bigint;
}

export async function loadDeploymentStatus(): Promise<DeploymentStatus> {
  const chainId = await publicClient.getChainId();
  const block = await publicClient.getBlockNumber();
  let coreVerified = false;
  let coreError: string | undefined;
  try {
    await verifyAmmoraV4CoreAtBlock(publicClient, {
      configRegistry: REGISTRY,
      launchFactory: FACTORY,
      graduationAdapter: LAUNCH.graduationAdapter as Address,
      feePolicy: LAUNCH.feePolicy as Address,
      routePolicyRegistry: deployment.contracts.policy.tokenPolicyRegistry as Address,
    }, block);
    coreVerified = true;
  } catch (e) {
    coreError = e instanceof Error ? e.message.slice(0, 220) : String(e).slice(0, 220);
  }
  const nextConfigId = await publicClient.readContract({
    address: REGISTRY, abi: ammoraLaunchConfigRegistryV4Abi, functionName: 'nextConfigId',
  });
  return {
    chainId, block, slot: deployment.slot, sourceCommit: deployment.sourceCommit,
    factory: FACTORY, registry: REGISTRY,
    firstBuyExecutor: LAUNCH.firstBuyExecutor as Address,
    graduationAdapter: LAUNCH.graduationAdapter as Address,
    feePolicy: LAUNCH.feePolicy as Address,
    weth: WETH, startBlock: deployment.startBlock, coreVerified, coreError, nextConfigId,
  };
}

/* ---- Last-good deployment status cache (module state + sessionStorage) ----
   A successful deployment read is kept; if a later refresh fails (usually a
   public-RPC 429), the UI keeps showing this data with a "last verified"
   label instead of a full red error panel. */

let lastGoodDeployment: DeploymentStatus | null = null;
const DEPLOYMENT_CACHE_KEY = 'rantaupad:deployment:v1';

interface StoredDeployment {
  chainId: number;
  block: string;
  slot: string;
  sourceCommit: string;
  factory: Address;
  registry: Address;
  firstBuyExecutor: Address;
  graduationAdapter: Address;
  feePolicy: Address;
  weth: Address;
  startBlock: string;
  coreVerified: boolean;
  coreError?: string;
  nextConfigId: string;
}

export function rememberDeploymentStatus(s: DeploymentStatus): void {
  lastGoodDeployment = s;
  try {
    const stored: StoredDeployment = {
      chainId: s.chainId, block: s.block.toString(), slot: s.slot, sourceCommit: s.sourceCommit,
      factory: s.factory, registry: s.registry, firstBuyExecutor: s.firstBuyExecutor,
      graduationAdapter: s.graduationAdapter, feePolicy: s.feePolicy, weth: s.weth,
      startBlock: s.startBlock.toString(), coreVerified: s.coreVerified, coreError: s.coreError,
      nextConfigId: s.nextConfigId.toString(),
    };
    sessionStorage.setItem(DEPLOYMENT_CACHE_KEY, JSON.stringify(stored));
  } catch { /* storage unavailable (private mode etc.) — module state still holds it */ }
}

export function loadCachedDeploymentStatus(): DeploymentStatus | null {
  if (lastGoodDeployment) return lastGoodDeployment;
  try {
    const raw = sessionStorage.getItem(DEPLOYMENT_CACHE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as StoredDeployment;
    // Only trust a cache entry that describes this exact deployment.
    if (s.factory !== FACTORY || s.registry !== REGISTRY || s.slot !== deployment.slot) return null;
    lastGoodDeployment = {
      chainId: s.chainId, block: BigInt(s.block), slot: s.slot, sourceCommit: s.sourceCommit,
      factory: s.factory, registry: s.registry, firstBuyExecutor: s.firstBuyExecutor,
      graduationAdapter: s.graduationAdapter, feePolicy: s.feePolicy, weth: s.weth,
      startBlock: BigInt(s.startBlock), coreVerified: s.coreVerified, coreError: s.coreError,
      nextConfigId: BigInt(s.nextConfigId),
    };
    return lastGoodDeployment;
  } catch {
    return null;
  }
}

export interface LaunchConfig {
  configId: bigint;
  configHash: Hex;
  enabled: boolean;
  quoteToken: Address;
  partnerRecipient: Address;
  poolCreationFee: bigint;
  totalSupply: bigint;
  tokenDecimals: number;
  creatorShareOfNonProtocolBps: number;
  migrationQuoteThreshold: bigint;
  migrationBaseThreshold: bigint;
  migrationMode: number;
  blocked: boolean;
}

export async function loadConfig(configId: bigint): Promise<LaunchConfig> {
  const [cfg, enabled, configHash] = await Promise.all([
    publicClient.readContract({ address: REGISTRY, abi: ammoraLaunchConfigRegistryV4Abi, functionName: 'get', args: [configId] }),
    publicClient.readContract({ address: REGISTRY, abi: ammoraLaunchConfigRegistryV4Abi, functionName: 'enabled', args: [configId] }),
    publicClient.readContract({ address: REGISTRY, abi: ammoraLaunchConfigRegistryV4Abi, functionName: 'configHash', args: [configId] }),
  ]);
  return {
    configId, configHash, enabled,
    quoteToken: cfg.quoteToken, partnerRecipient: cfg.partnerRecipient,
    poolCreationFee: cfg.poolCreationFee, totalSupply: cfg.totalSupply,
    tokenDecimals: cfg.tokenDecimals,
    creatorShareOfNonProtocolBps: cfg.creatorShareOfNonProtocolBps,
    migrationQuoteThreshold: cfg.migrationQuoteThreshold,
    migrationBaseThreshold: cfg.migrationBaseThreshold,
    migrationMode: cfg.migrationMode,
    blocked: isBlockedConfig(configId, configHash),
  };
}

export interface Launch {
  token: Address;
  curve: Address;
  creator: Address;
  configId: bigint;
  configHash: Hex;
  metadataURI: string;
  blockNumber: bigint;
  txHash: Hex;
  name?: string;
  symbol?: string;
  timestamp?: bigint;
  imageUrl?: string;
  graduation?: Graduation;
  /** RantauPad's own proof launch — pinned to the top of the grid. */
  pinned?: boolean;
}

const launchCreatedEvent = parseAbiItem(
  'event LaunchCreated(address indexed token, address indexed curve, address indexed creator, uint256 configId, bytes32 configHash, uint16 protocolVersion, string metadataURI)',
);

/** Scan backwards in bounded 2,000-block chunks; never one giant history scan. */
export async function fetchLatestLaunches(maxLaunches = 12, maxChunks = 6): Promise<Launch[]> {
  const latest = await publicClient.getBlockNumber();
  const out: Launch[] = [];
  let end = latest;
  for (let i = 0; i < maxChunks && out.length < maxLaunches; i++) {
    const from = end - 1999n > 0n ? end - 1999n : 0n;
    const logs = await publicClient.getLogs({
      address: FACTORY, event: launchCreatedEvent, fromBlock: from, toBlock: end,
    });
    for (const l of logs) {
      out.push({
        token: l.args.token!, curve: l.args.curve!, creator: l.args.creator!,
        configId: l.args.configId!, configHash: l.args.configHash!, metadataURI: l.args.metadataURI ?? '',
        blockNumber: l.blockNumber!, txHash: l.transactionHash!,
      });
    }
    if (from === 0n) break;
    end = from - 1n;
  }
  out.sort((a, b) => (a.blockNumber < b.blockNumber ? 1 : -1));
  return out.slice(0, maxLaunches);
}

/**
 * Targeted fetch of the RantauPad proof launch (RANTAU) for when the launch
 * flood pushes it out of the backwards scan window: resolve the pair on the
 * factory, then read the LaunchCreated log of its one known launch block.
 * Two paced reads total — never a rescan. Returns null on any failure so the
 * grid simply renders without the pin.
 */
export async function fetchPinnedLaunch(): Promise<Launch | null> {
  try {
    const pair = await resolveTokenCurvePair(RANTAU.token);
    const logs = await publicClient.getLogs({
      address: FACTORY, event: launchCreatedEvent, args: { token: RANTAU.token },
      fromBlock: RANTAU.launchBlock, toBlock: RANTAU.launchBlock,
    });
    const log = logs.find((l) => l.args.curve?.toLowerCase() === pair.curve.toLowerCase()) ?? logs[0];
    if (!log) return null;
    return {
      token: pair.token, curve: pair.curve, creator: log.args.creator!,
      configId: log.args.configId!, configHash: log.args.configHash!,
      metadataURI: log.args.metadataURI ?? '',
      blockNumber: log.blockNumber!, txHash: log.transactionHash!,
      name: RANTAU.name, symbol: RANTAU.symbol,
      pinned: true,
    };
  } catch {
    return null;
  }
}

export async function loadTokenMeta(token: Address): Promise<{ name: string; symbol: string; decimals: number }> {
  const [name, symbol, decimals] = await Promise.all([
    publicClient.readContract({ address: token, abi: erc20Abi, functionName: 'name' }),
    publicClient.readContract({ address: token, abi: erc20Abi, functionName: 'symbol' }),
    publicClient.readContract({ address: token, abi: erc20Abi, functionName: 'decimals' }),
  ]);
  return { name, symbol, decimals };
}

/**
 * Creator metadata lives on the V4 factory and is keyed by curve, not by the
 * ERC-20 address: creatorMetadataURI(curve) / setCreatorMetadataURI(curve, uri).
 */
export async function loadCreatorMetadataURI(curve: Address): Promise<string> {
  return publicClient.readContract({
    address: FACTORY, abi: ammoraLaunchFactoryV4Abi, functionName: 'creatorMetadataURI', args: [curve],
  });
}

/** Resolve a token address to its curve, or a curve address to its token. */
export async function resolveTokenCurvePair(input: Address): Promise<{ token: Address; curve: Address }> {
  const curve = await publicClient.readContract({
    address: FACTORY, abi: ammoraLaunchFactoryV4Abi, functionName: 'curveForToken', args: [input],
  });
  if (curve.toLowerCase() !== ZERO.toLowerCase()) return { token: input, curve };
  const token = await publicClient.readContract({
    address: FACTORY, abi: ammoraLaunchFactoryV4Abi, functionName: 'tokenForCurve', args: [input],
  });
  if (token.toLowerCase() !== ZERO.toLowerCase()) return { token, curve: input };
  throw new Error('That address is not a token or curve registered by the Ammora V4 factory.');
}

export async function loadBlockTimestamp(blockNumber: bigint): Promise<bigint> {
  const block = await publicClient.getBlock({ blockNumber });
  return block.timestamp;
}

export interface CurveState {
  curve: Address;
  configId: bigint;
  baseToken: Address;
  quoteToken: Address;
  creator: Address;
  status: number;
  currentFeeBps: number;
  baseReserve: bigint;
  quoteReserve: bigint;
  migrationQuoteThreshold: bigint;
  migrationBaseThreshold: bigint;
  canonicalPool: Address;
}

export async function loadCurveState(curve: Address): Promise<CurveState> {
  const read = (functionName: string) =>
    publicClient.readContract({ address: curve, abi: ammoraLaunchPoolV4Abi, functionName: functionName as never });
  const [configId, baseToken, quoteToken, creator, status, currentFeeBps, baseReserve, quoteReserve, migQ, migB, canonicalPool] =
    await Promise.all([
      read('configId'), read('baseToken'), read('quoteToken'), read('creator'), read('status'),
      read('currentFeeBps'), read('baseReserve'), read('quoteReserve'),
      read('migrationQuoteThreshold'), read('migrationBaseThreshold'), read('canonicalPool'),
    ]);
  return {
    curve,
    configId: configId as bigint, baseToken: baseToken as Address, quoteToken: quoteToken as Address,
    creator: creator as Address, status: Number(status), currentFeeBps: Number(currentFeeBps),
    baseReserve: baseReserve as bigint, quoteReserve: quoteReserve as bigint,
    migrationQuoteThreshold: migQ as bigint, migrationBaseThreshold: migB as bigint,
    canonicalPool: canonicalPool as Address,
  };
}

export interface Graduation {
  usesQuoteThreshold: boolean;
  current: bigint; // net quote reserve when quote-threshold mode
  target: bigint;
  progressBps: bigint; // bigint math only
  state: 'Trading' | 'ReadyToMigrate' | 'Migrated';
}

export function graduationFromValues(quoteReserve: bigint, migrationQuoteThreshold: bigint, canonicalPool: Address): Graduation {
  const migrated = canonicalPool.toLowerCase() !== ZERO.toLowerCase();
  const usesQuoteThreshold = migrationQuoteThreshold > 0n;
  const current = quoteReserve;
  const target = migrationQuoteThreshold;
  const progressBps = usesQuoteThreshold && target > 0n ? (current * 10000n) / target : 0n;
  const state = migrated ? 'Migrated' : usesQuoteThreshold && current >= target ? 'ReadyToMigrate' : 'Trading';
  return { usesQuoteThreshold, current, target, progressBps, state };
}

export function graduationOf(s: CurveState): Graduation {
  return graduationFromValues(s.quoteReserve, s.migrationQuoteThreshold, s.canonicalPool);
}

/** Lightweight card read: only the three pool values a graduation bar needs. */
export async function loadLaunchGraduation(curve: Address): Promise<Graduation> {
  const read = (functionName: string) =>
    publicClient.readContract({ address: curve, abi: ammoraLaunchPoolV4Abi, functionName: functionName as never });
  const [quoteReserve, migrationQuoteThreshold, canonicalPool] = await Promise.all([
    read('quoteReserve'), read('migrationQuoteThreshold'), read('canonicalPool'),
  ]);
  return graduationFromValues(quoteReserve as bigint, migrationQuoteThreshold as bigint, canonicalPool as Address);
}

export interface SwapQuote { amountOut: bigint; amountLeft: bigint; fee: bigint; nextSqrtPrice: bigint }

export async function quoteCurve(curve: Address, amountIn: bigint, baseForQuote: boolean): Promise<SwapQuote> {
  const [result, fee] = await publicClient.readContract({
    address: curve, abi: ammoraLaunchPoolV4Abi, functionName: 'quoteExactInput', args: [amountIn, baseForQuote],
  });
  return { amountOut: result.amountOut, amountLeft: result.amountLeft, fee, nextSqrtPrice: result.nextSqrtPrice };
}

export async function predictLaunch(creator: Address, configId: bigint, metadataURI: string) {
  const block = await publicClient.getBlockNumber();
  return getAmmoraV4PredictedLaunchAtBlock(publicClient, FACTORY, creator, configId, metadataURI, block);
}

export async function readAllowance(token: Address, owner: Address, spender: Address): Promise<bigint> {
  return publicClient.readContract({ address: token, abi: erc20Abi, functionName: 'allowance', args: [owner, spender] });
}

export function fmtUnits(v: bigint, decimals: number, maxFrac = 6): string {
  const s = formatUnits(v, decimals);
  const [i, f] = s.split('.');
  if (!f) return i;
  return `${i}.${f.slice(0, maxFrac).replace(/0+$/, '') || '0'}`;
}

export function shortAddr(a: string): string {
  return a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}

export function explorerAddr(a: string): string { return `${EXPLORER}/address/${a}`; }
export function explorerTx(h: string): string { return `${EXPLORER}/tx/${h}`; }

export { ammoraLaunchFactoryV4Abi, ammoraLaunchPoolV4Abi, erc20Abi };
