# RantauPad

**Launch a market, not just a token — on GIWA, powered by the Ammora SDK.**

RantauPad is a working launchpad for the Ammora Builder Mission (Season 2). It runs entirely on **GIWA Sepolia testnet (chain ID 91342)**, generation **auto-route**, using the public **@ammora-protocol/sdk 0.3.9** (exact pin) and viem. Testnet assets have no value. Nothing here is financial advice.

![screenshot placeholder](docs/screenshot-placeholder.png)

## What it does

- **Live network panel (keyless)** — reads the Ammora deployment from the SDK catalog (`giwaSepoliaAutoRouteDeployment`) and verifies the V4 core bindings on-chain with the SDK's `verifyAmmoraV4CoreAtBlock`. Shows chain, block, slot, LaunchFactory, ConfigRegistry, FirstBuyExecutor, GraduationAdapter, WETH, and how many Configs are registered.
- **Latest launches** — scans `LaunchCreated` events from the Ammora V4 LaunchFactory backwards in bounded 2,000-block chunks (never a full-history scan), enriches each with the token's on-chain name/symbol, and supports **search** (name, symbol, addresses, creator, Config ID) and **sort** (newest/oldest block).
- **Graduation Readiness Meter** — for any selected curve, reads live curve state through the SDK's V4 pool ABI (`quoteReserve`, `migrationQuoteThreshold`, `canonicalPool`, status) and shows reserve progress toward graduation. **ReadyToMigrate** and **Migrated** are shown as separate states; price-triggered curves (threshold = 0) say so honestly instead of showing a fake meter.
- **Create Token** — loads any registry Config live (quote token, partner, pool creation fee, supply, graduation threshold), shows a **Fee Split Preview** (Creator vs Partner from the Config's `creatorShareOfNonProtocolBps`), and gates the launch behind a **Safety Launch Checklist**:
  - Config is **not** the blocked Config #6 (Registry `0x6d043014972b87406C4757a5f2d655A24e0b0aF9`, Config 6, hash `0x6048908774397e0691bb0e19f72dabb790eb0d892d6081d3622b39e7f738e667`) — hard-blocked per the docs graduation-readiness notice;
  - Config is enabled on-chain;
  - quote asset is honestly WETH, and the user acknowledges native ETH only pays gas + the pool creation fee;
  - name/symbol filled; wallet on chain 91342.
  The plan (predicted token + curve via the SDK's `getAmmoraV4PredictedLaunchAtBlock`, exact native value) is reviewed before the wallet is asked to sign `createLaunch` on the V4 factory.
- **Buy / Sell** — quote first through the curve's `quoteExactInput`, minimum-out computed with bigint slippage math, then — only on confirm — an exact-amount ERC-20 approval (never unlimited) if allowance is short, followed by `swapExactInput` through the user's wallet.
- **Proof section** — SDK version, chain, docs and explorer links, and the session's transaction hashes with explorer links.

All execution-critical values are `bigint` end to end; floats are never used for money math (display formatting only).

## Run locally

```bash
nvm use 24            # Node 22 or 24
npm install
npm run dev           # http://localhost:5173
```

Keyless verification of the live GIWA deployment (no wallet, no key):

```bash
node scripts/verify-deployment.mjs
```

Production build:

```bash
npm run build         # outputs dist/ with relative base './' for GitHub Pages subpaths
```

Deploy: push to `main` — `.github/workflows/deploy.yml` builds and publishes to GitHub Pages.

## Architecture

- `src/lib/ammora.ts` — SDK integration: deployment catalog, V4 core verification, Config reads via `ammoraLaunchConfigRegistryV4Abi`, launch event scanning, curve state/quote via `ammoraLaunchPoolV4Abi`, predicted launches, graduation math.
- `src/lib/wallet.ts` — wallet connection via `window.ethereum` (connect, switch/add GIWA Sepolia, balance), transaction sending and receipt waiting. The wallet is the only signer; RantauPad never sees a private key.
- `src/App.tsx` — UI: header/wallet, live network, launches, curve inspector (meter + trade), create token (checklist + fee preview), proof.
- `scripts/verify-deployment.mjs` — the same keyless checks as the live panel, runnable in CI/terminal.

Example operator wallet referenced in planning docs (Config owner example, **not** used by this app for any transaction): `0xd4862fc3c5f156791d48f2d5e90923c2eca0f1a2`.

## Limitations (honest)

- **SDK V3/V4 split:** `ALCClient`'s config catalog (`listConfigs`/`getConfig`) targets the segmented-V3 registry and cannot decode the V4 auto-route registry (verified empirically — decoding reverts/mismatches). RantauPad therefore reads V4 Configs and curves through the SDK's exported V4 ABIs (`ammoraLaunchConfigRegistryV4Abi`, `ammoraLaunchFactoryV4Abi`, `ammoraLaunchPoolV4Abi`) and SDK helpers (`verifyAmmoraV4CoreAtBlock`, `getAmmoraV4PredictedLaunchAtBlock`). The atomic first-buy planner (`planExistingConfigAtomicFirstBuy`) belongs to the portable/custom-deployment surface, so Create Token launches without an atomic first buy; users buy on the curve right after launch instead.
- **Runtime hash pinning is partial in SDK 0.3.9:** `verifyAmmoraDeploymentRuntime` with `giwaSepoliaAutoRouteRuntimeHashes` stops at the fee-policy contract (`0x17B44C14F640fD429740FA3220f47a567c62725C`), whose hash is not in that map. The app relies on V4 core binding verification + live registry reads, and the verify script reports this openly.
- **First buy / settlement asset:** trades and first buys settle in **WETH**; native ETH covers gas and the pool creation fee only. The UI never relabels WETH as ETH.
- **Public RPC latency:** the public GIWA RPC can take >10 s per call from some regions; reads use a 60 s timeout and the launches scan is chunked, but first paint can be slow on a cold connection.
- **Bundle size:** the production JS chunk is ~666 kB (the SDK is comprehensive); acceptable for a testnet demo, code-splitting is future work.
- Token metadata URIs are passed through to the factory as given; RantauPad does not host or fetch metadata content.
- No graduation/migration execution button: the meter reports state; migration itself is intentionally out of scope for this submission.

## Credits

Built with the [Ammora SDK](https://www.npmjs.com/package/@ammora-protocol/sdk) and [Ammora Docs](https://docs.ammora.org/) on [GIWA](https://giwa.io) Sepolia. "Rantau" is the Minangkabau tradition of venturing out to build something of your own — a small touch of West Sumatra in the footer.

Independent project for the Ammora Builder Mission; not affiliated with Ammora or GIWA.
