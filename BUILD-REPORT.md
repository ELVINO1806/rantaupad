# BUILD REPORT — RantauPad

Date: 2026-11-30 (Asia/Jakarta) · Node v24.22.1 · npm 10.9.4

## Build
```
> rantaupad@0.0.0 build
> tsc -b && vite build
vite v8.4.0 building client environment for production...
transforming...
✓ 453 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                   0.50 kB │ gzip:   0.33 kB
dist/assets/index-BxCzuYtA.css    4.66 kB │ gzip:   1.50 kB
dist/assets/ccip-B96wAAJQ.js      4.39 kB │ gzip:   1.94 kB
dist/assets/index-a-KEV08j.js   666.24 kB │ gzip: 196.68 kB
[plugin builtin:vite-reporter] 
(!) Some chunks are larger than 500 kB after minification. Consider:
- Using dynamic import() to code-split the application
- Use build.rolldownOptions.output.codeSplitting to improve chunking: https://rolldown.rs/reference/OutputOptions.codeSplitting
- Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.
✓ built in 650ms
```

## Keyless verification — node scripts/verify-deployment.mjs
```
=== RantauPad keyless verification ===
SDK deployment slot: v4-auto-route-20260917
sourceCommit: 258e87b608b8f998e550142531d108e21c7282f6
RPC chainId: 91342 OK (GIWA Sepolia)
latest block: 42663799
LaunchFactory: 0x35353a2Dab7426EcCAe6f5FB267702a542ab68fA
ConfigRegistry: 0x6d043014972b87406C4757a5f2d655A24e0b0aF9
FirstBuyExecutor: 0x1a19a3b0e69b33db3a2f9b2487866b4be04dd451
GraduationAdapter: 0xF1A0f23036Aae88EEcecd1D9205Dd78c388fe263
WETH (wrappedNative): 0x4200000000000000000000000000000000000006
deployment startBlock: 36220000
verifyAmmoraV4CoreAtBlock: PASS at block 42663799
verifyAmmoraDeploymentRuntime: NOT FULLY PINNED - runtime code hash is not pinned for 0x17B44C14F640fD429740FA3220f47a567c62725C
  (honest note: the auto-route runtime hash map shipped in SDK 0.3.9 does not pin every
   V4 core contract, e.g. the fee policy. RantauPad therefore relies on
   verifyAmmoraV4CoreAtBlock binding checks + live registry reads in the UI.)
ConfigRegistry nextConfigId: 133
Config #6 hash: 0x6048908774397e0691bb0e19f72dabb790eb0d892d6081d3622b39e7f738e667 | enabled: false (RantauPad hard-blocks this Config)
LaunchCreated events in last 2000 blocks: 21
  block 42663549 token 0xe7384517bA70CBF0C20b390A31643f68d4F8d343 curve 0x64C4f98E96F2934e38160dA1D71A48F602b9A7dF configId 132 tx 0xa71da21ef83d4eb910504dc1dadcb701ba79c4540c1e63c9099002b20755fddb
  block 42663691 token 0x23bb91873Bc642BAc59d5d852D715637d3feB9b5 curve 0xBEA7Fa5260325068e014019e4e0f1420941d03b7 configId 114 tx 0xfa87c356e2088b90718cf4ec6d8bbc7a20a3a3637e87b6b7f20f73e5e60ea0da
  block 42663732 token 0xFf5876b8f700FA66eeFA2e7c56fC883C998c26B1 curve 0xc929b9E74202D4Ca3AB8B79470a447B8e8Bfd29A configId 114 tx 0x90b002b27d9b75951eaedf36c2eba227d53713bbc146ae3dd9101e04065fe6cf
=== verification finished ===
```

## Empirically verified during development (live GIWA Sepolia reads)

- RPC chainId 91342, block ~42,663,799 at verification time.
- `verifyAmmoraV4CoreAtBlock`: PASS.
- `verifyAmmoraDeploymentRuntime` + `giwaSepoliaAutoRouteRuntimeHashes`: NOT fully pinned — stops at fee policy `0x17B44C14F640fD429740FA3220f47a567c62725C` (hash absent from the SDK 0.3.9 auto-route map). Reported honestly in app + script.
- ConfigRegistry `nextConfigId` = 133. Config #6: enabled = false, hash = `0x6048908774397e0691bb0e19f72dabb790eb0d892d6081d3622b39e7f738e667` — exactly the blocked identity; hard-block implemented by ID + hash.
- Configs 114/115: enabled, quote = WETH `0x4200000000000000000000000000000000000006`, poolCreationFee = 0, creatorShareOfNonProtocolBps = 2000, migrationQuoteThreshold ≈ 0.05 WETH, mode 1 (Compounding).
- `LaunchCreated` scan: 21 events in the last 2,000 blocks at probe time; latest launches use Configs 114/115/132.
- Curve state + quote via V4 pool ABI: e.g. curve `0xEeb946925208e67410C958E255Be80AF59BE14dA` (token Moralume/MLU) status 1, quoteReserve 0.002137 WETH vs threshold ~0.05 WETH; quote for 0.001 WETH in returned amountOut + fee correctly.
- `ALCClient.listConfigs/getConfig` FAILS against the V4 auto-route registry (V3 segmented struct decoding mismatch) — documented in README Limitations; V4 ABIs from the SDK are used instead.

## Features that actually work

| Feature | Status |
|---|---|
| Connect Wallet + switch/add GIWA Sepolia + ETH balance | Implemented (window.ethereum / viem); needs user's wallet to exercise |
| Live network panel + SDK V4 core verification | Verified live from Node probe + same code path in UI |
| Latest launches (chunked LaunchCreated scan) + token name enrichment | Verified live (21 events / 2,000 blocks) |
| Search + sort on launches | Implemented (client-side over scanned set) |
| Graduation Readiness Meter (reserve vs threshold, ReadyToMigrate vs Migrated separate) | Verified live against a real curve; price-triggered curves handled honestly |
| Create Token: Config load, Fee Split Preview, Safety Checklist (blocks #6, confirm disabled until green), plan via SDK predicted launch, wallet-signed `createLaunch` | Reads + plan path verified; signing path implemented, not exercised (no transactions by design in this stage) |
| Buy/Sell: SDK-ABI quote, bigint min-out, exact-amount approval, wallet-signed `swapExactInput` | Quote verified live; signing path implemented, not exercised |
| Proof section + session tx hashes with explorer links | Implemented |

## Limitations

See README.md "Limitations" — V3/V4 SDK split, partial runtime pinning in SDK 0.3.9, WETH settlement honesty, public-RPC latency, ~666 kB JS chunk, no migration execution button, screenshot is a placeholder file until the site is deployed.
