// RantauPad — keyless deployment verification for GIWA Sepolia (chain 91342).
// No wallet, no private key, read-only. Run: node scripts/verify-deployment.mjs
import { createPublicClient, http, parseAbiItem } from 'viem';
import {
  giwaSepoliaAutoRouteDeployment,
  giwaSepoliaAutoRouteRuntimeHashes,
  verifyAmmoraDeploymentRuntime,
  verifyAmmoraV4CoreAtBlock,
  ammoraLaunchConfigRegistryV4Abi,
} from '@ammora-protocol/sdk';

const RPC = 'https://sepolia-rpc.giwa.io';
const client = createPublicClient({ transport: http(RPC, { timeout: 90_000, retryCount: 1 }) });
const dep = giwaSepoliaAutoRouteDeployment;
const L = dep.contracts.launch;

console.log('=== RantauPad keyless verification ===');
console.log('SDK deployment slot:', dep.slot);
console.log('sourceCommit:', dep.sourceCommit);
const chainId = await client.getChainId();
console.log('RPC chainId:', chainId, chainId === 91342 ? 'OK (GIWA Sepolia)' : 'MISMATCH');
const block = await client.getBlockNumber();
console.log('latest block:', block.toString());
console.log('LaunchFactory:', L.factory);
console.log('ConfigRegistry:', L.configRegistry);
console.log('FirstBuyExecutor:', L.firstBuyExecutor);
console.log('GraduationAdapter:', L.graduationAdapter);
console.log('WETH (wrappedNative):', dep.contracts.tokens.wrappedNative);
console.log('deployment startBlock:', dep.startBlock.toString());

try {
  const core = await verifyAmmoraV4CoreAtBlock(client, {
    configRegistry: L.configRegistry,
    launchFactory: L.factory,
    graduationAdapter: L.graduationAdapter,
    feePolicy: L.feePolicy,
    routePolicyRegistry: dep.contracts.policy.tokenPolicyRegistry,
  }, block);
  console.log('verifyAmmoraV4CoreAtBlock: PASS at block', core.asOfBlock.toString());
} catch (e) {
  console.log('verifyAmmoraV4CoreAtBlock: FAIL -', String(e.message || e).slice(0, 200));
}

try {
  const v = await verifyAmmoraDeploymentRuntime(client, dep, block, giwaSepoliaAutoRouteRuntimeHashes);
  console.log('verifyAmmoraDeploymentRuntime: PASS,', v.contracts.length, 'contracts pinned');
} catch (e) {
  console.log('verifyAmmoraDeploymentRuntime: NOT FULLY PINNED -', String(e.message || e).slice(0, 200));
  console.log('  (honest note: the auto-route runtime hash map shipped in SDK 0.3.9 does not pin every');
  console.log('   V4 core contract, e.g. the fee policy. RantauPad therefore relies on');
  console.log('   verifyAmmoraV4CoreAtBlock binding checks + live registry reads in the UI.)');
}

const next = await client.readContract({ address: L.configRegistry, abi: ammoraLaunchConfigRegistryV4Abi, functionName: 'nextConfigId' });
console.log('ConfigRegistry nextConfigId:', next.toString());
const blockedHash = await client.readContract({ address: L.configRegistry, abi: ammoraLaunchConfigRegistryV4Abi, functionName: 'configHash', args: [6n] });
const blockedEnabled = await client.readContract({ address: L.configRegistry, abi: ammoraLaunchConfigRegistryV4Abi, functionName: 'enabled', args: [6n] });
console.log('Config #6 hash:', blockedHash, '| enabled:', blockedEnabled, '(RantauPad hard-blocks this Config)');

const ev = parseAbiItem('event LaunchCreated(address indexed token, address indexed curve, address indexed creator, uint256 configId, bytes32 configHash, uint16 protocolVersion, string metadataURI)');
const logs = await client.getLogs({ address: L.factory, event: ev, fromBlock: block - 2000n, toBlock: block });
console.log('LaunchCreated events in last 2000 blocks:', logs.length);
for (const l of logs.slice(-3)) {
  console.log('  block', l.blockNumber.toString(), 'token', l.args.token, 'curve', l.args.curve, 'configId', l.args.configId.toString(), 'tx', l.transactionHash);
}
console.log('=== verification finished ===');
