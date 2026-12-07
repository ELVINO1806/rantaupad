# RantauPad

**Launch a market, not just a token — on GIWA, powered by the Ammora SDK.**

RantauPad is a working launchpad for the Ammora Builder Mission (Season 2). It runs entirely on **GIWA Sepolia testnet (chain ID 91342)**, generation **auto-route**, using the public **@ammora-protocol/sdk 0.3.9** (exact pin) and viem. Testnet assets have no value. Nothing here is financial advice.

![RantauPad live site](docs/screenshot.png)

## What it does

- **Live network panel (keyless)** — reads the Ammora deployment from the SDK catalog (`giwaSepoliaAutoRouteDeployment`) and verifies the V4 core bindings on-chain with the SDK's `verifyAmmoraV4CoreAtBlock`. Shows chain, block, slot, LaunchFactory, ConfigRegistry, FirstBuyExecutor, GraduationAdapter, WETH, and how many Configs are registered.
- **Latest launches as token cards** — scans `LaunchCreated` events from the Ammora V4 LaunchFactory backwards in bounded 2,000-block chunks (never a full-history scan), and renders a pump.fun-style card grid: token artwork, name/symbol, short addresses, Config ID, a per-card **graduation progress bar**, a **Fresh** badge for launches under 30 minutes old, and a Trade button that loads the curve below. Supports **search** (name, symbol, addresses, creator, Config ID) and **sort** (newest/oldest block). A scrolling **activity ticker** under the hero reuses the same scan — no extra RPC calls.
- **Token images from on-chain metadata** — each card resolves artwork from the token's metadata pointers: first `creatorMetadataURI(curve)` on the V4 factory, then the `metadataURI` from its `LaunchCreated` event. URIs may be `https://`, `ipfs://` (resolved through a public gateway), or `data:application/json`; the JSON's `image` field may itself be https or ipfs. Results are cached per token, and any token whose metadata is missing or unreachable gets a **deterministic generated avatar** (hash-gradient + symbol initials), so every card always has a visual.
- **Graduation Readiness Meter** — for any selected curve, reads live curve state through the SDK's V4 pool ABI (`quoteReserve`, `migrationQuoteThreshold`, `canonicalPool`, status) and shows reserve progress toward graduation. **ReadyToMigrate** and **Migrated** are shown as separate states; price-triggered curves (threshold = 0) say so honestly instead of showing a fake meter.
- **Create Token** — loads any registry Config live (quote token, partner, pool creation fee, supply, graduation threshold), shows a **Fee Split Preview** (Creator vs Partner from the Config's `creatorShareOfNonProtocolBps`), and gates the launch behind a **Safety Launch Checklist**:
  - Config is **not** the blocked Config #6 (Registry `0x6d043014972b87406C4757a5f2d655A24e0b0aF9`, Config 6, hash `0x6048908774397e0691bb0e19f72dabb790eb0d892d6081d3622b39e7f738e667`) — hard-blocked per the docs graduation-readiness notice;
  - Config is enabled on-chain;
  - quote asset is honestly WETH, and the user acknowledges native ETH only pays gas + the pool creation fee;
  - name/symbol filled; wallet on chain 91342.
  The plan (predicted token + curve via the SDK's `getAmmoraV4PredictedLaunchAtBlock`, exact native value) is reviewed before the wallet is asked to sign `createLaunch` on the V4 factory.
  - **Token image at launch:** the form takes an optional **Token image URL** with a live preview and builds the token metadata JSON `{name, symbol, description, image}` for you. Two modes: **Data URI** (default when an image is set) base64-encodes that JSON into a `data:application/json` URI used as the launch metadata URI — instant, no hosting or IPFS account needed (the JSON travels inside the URI; the image file itself still lives at the URL you provide); or **Manual URI**, where you paste a metadata URI you already host.
- **Creator Tools** — for tokens that already launched: enter a token address (a curve address also works — the factory resolves the pair via `curveForToken`/`tokenForCurve`), see its creator and current `creatorMetadataURI`, and set a new one through your wallet via the factory's `setCreatorMetadataURI(curve, uri)`. Only the token's creator can do this on-chain; anyone else's transaction reverts, and the panel says so before and after the attempt.
- **Buy / Sell** — quote first through the curve's `quoteExactInput`, minimum-out computed with bigint slippage math, then — only on confirm — an exact-amount ERC-20 approval (never unlimited) if allowance is short, followed by `swapExactInput` through the user's wallet.
- **Wrap ETH ↔ WETH** — a small panel next to the trade tools: live ETH + WETH balances for the connected wallet, and wrap/unwrap through the canonical WETH contract's `deposit()` / `withdraw()` (1:1, always redeemable), signed by the user's wallet.
- **NFT Market** — a friendly parody of the big NFT marketplaces, running on RantauPad's own contracts (see the [NFT Market](#nft-market) section below): a live collection grid read from the `RantauFactory`, per-collection mint progress and price, wallet-signed minting, and a **Submit your collection** form that lists a brand-new collection with one signature.
- **Proof section** — SDK version, chain, docs and explorer links, the session's transaction hashes with explorer links, and a permanent **proof launch**: **RANTAU (RTU)**, launched from this app through the V4 factory (Config #115) — token `0x065Cb02B6D3Ea8cb77a1aC201709B56DaBb60DD3`, curve `0xcBeB6A0D5ab4E09d6880c10f0C7362e8AA3B8C89`, creator `0xd4862fc3c5f156791d48f2d5e90923c2eca0f1a2`, launch tx `0x8fcf90a8c39874ace54ba93c53f41dbf6e4bfeefdf8e02e9065ad5def09f412f`. Its artwork (`public/tokens/rtu.png`, perahu layar emas + rumah gadang; the original SVG logo stays at `public/tokens/rtu.svg`) and metadata (`public/metadata/rtu.json`) are hosted by this site; when the creator wallet is connected, Creator Tools shows a one-click card that points RANTAU's on-chain creator metadata at that hosted JSON.
- **Share-ready** — full Open Graph / Twitter card tags with a 1200×630 share image (`public/og.png`), so the site link renders as a proper card when posted to X.

All execution-critical values are `bigint` end to end; floats are never used for money math (display formatting only).

## Reviewer guide

Verify RantauPad in 3 steps:

1. **Check the live panel.** The network section reads the Ammora deployment from the SDK catalog and verifies the V4 core bindings on-chain — live chain state, not screenshots.
2. **Open the proof launch.** Follow the RANTAU launch transaction in the Proof section (also linked above): a real `createLaunch` from this app, with its token and curve on the GIWA explorer.
3. **Try a testnet trade.** Connect a wallet on GIWA Sepolia (91342), pick any launch card, and buy a tiny amount on its curve — quotes, exact-amount approvals, and the swap are all built by the app.

## On-chain proof

The proof token **RANTAU (RTU)** — token `0x065Cb02B6D3Ea8cb77a1aC201709B56DaBb60DD3`, curve `0xcBeB6A0D5ab4E09d6880c10f0C7362e8AA3B8C89`, creator `0xd4862fc3c5f156791d48f2d5e90923c2eca0f1a2` — was launched and traded through this app on GIWA Sepolia. All transactions below are confirmed (status ok) on the [GIWA Sepolia explorer](https://sepolia-explorer.giwa.io):

| Step | Transaction | Link |
| --- | --- | --- |
| Launch (`createLaunch`, Config #115) | `0x8fcf90a8c39874ace54ba93c53f41dbf6e4bfeefdf8e02e9065ad5def09f412f` | [explorer](https://sepolia-explorer.giwa.io/tx/0x8fcf90a8c39874ace54ba93c53f41dbf6e4bfeefdf8e02e9065ad5def09f412f) |
| Creator metadata set (token image) | `0x3afb7815a49ef7ac5b4642ba04ea6da7215ee169b0f0088c4e9ea905a8a754d0` | [explorer](https://sepolia-explorer.giwa.io/tx/0x3afb7815a49ef7ac5b4642ba04ea6da7215ee169b0f0088c4e9ea905a8a754d0) |
| Buy — WETH approval (exact amount) | `0x755c4de5784794991852ada0ce071677f6e3a5eb96e3eb86226fa1e08628ed71` | [explorer](https://sepolia-explorer.giwa.io/tx/0x755c4de5784794991852ada0ce071677f6e3a5eb96e3eb86226fa1e08628ed71) |
| Buy — 0.00001 WETH → 580,230.14 RTU | `0xf45d244f012e7bbc59b4f0f58b8d1d9abb738547a6d387f9802bd5c2909fbd3c` | [explorer](https://sepolia-explorer.giwa.io/tx/0xf45d244f012e7bbc59b4f0f58b8d1d9abb738547a6d387f9802bd5c2909fbd3c) |
| Sell — 100 RTU (#1) | `0x9398c5c59b1836e155f8cc8d8bd46210daff61a1bec45e481bebcca8bf96bd30` | [explorer](https://sepolia-explorer.giwa.io/tx/0x9398c5c59b1836e155f8cc8d8bd46210daff61a1bec45e481bebcca8bf96bd30) |
| Sell — 100 RTU (#2) | `0xcee96f5b6ccf2bf0917f700a2cbf397543818e88c314ee8b6245db388d30d79a` | [explorer](https://sepolia-explorer.giwa.io/tx/0xcee96f5b6ccf2bf0917f700a2cbf397543818e88c314ee8b6245db388d30d79a) |

## NFT Market

Since v3.0, RantauPad also runs a small NFT market on GIWA Sepolia — a parody of the big marketplaces, built on two contracts of its own (sources in [`contracts/`](contracts/), design notes in [`contracts/README.md`](contracts/README.md)):

- **RantauFactory** — `0x4046724c0203D80b6038A41681ed15F6D5601797` · deploy tx [`0xcfcf139439e2bf6ef39e240907a3697ff68d04a825ea80c5a490f17204fadf79`](https://sepolia-explorer.giwa.io/tx/0xcfcf139439e2bf6ef39e240907a3697ff68d04a825ea80c5a490f17204fadf79). The factory has **no owner and no privileged functions**: it cannot be paused, upgraded, or censored, and it holds no funds. Its whole surface is `createCollection(...)`, `getCollections()`, and `collectionCount()`.
- **Genesis collection — Rantau Sailors (SAIL)** — `0x7912cAD84828cef61eaf24A4165dc2c6CEb9082d`, created by the same creator wallet as RANTAU (`0xd4862fc3c5f156791d48f2d5e90923c2eca0f1a2`), max supply 1000, free mint. Create tx [`0x56ec8ba5c87bdb4972238fd4ee880ac8b12a1547a1b9a3644f72d1d070c1926d`](https://sepolia-explorer.giwa.io/tx/0x56ec8ba5c87bdb4972238fd4ee880ac8b12a1547a1b9a3644f72d1d070c1926d); token #1 was minted in tx [`0x05dd56bfab5b62a532628d5cee205c744a241d9ba665556039ceff8dbfc133ed`](https://sepolia-explorer.giwa.io/tx/0x05dd56bfab5b62a532628d5cee205c744a241d9ba665556039ceff8dbfc133ed) and is held by the creator. Collection metadata: [`metadata/sailors.json`](https://elvino1806.github.io/rantaupad/metadata/sailors.json) (hosted by this site).

**The market page** reads `getCollections()` from the factory and, for each collection, its on-chain parameters (`name`, `symbol`, `creator`, `maxSupply`, `mintPrice`, `totalMinted`) plus its metadata JSON (https / ipfs / data:), and renders marketplace-style cards: artwork, creator, a minted-progress bar, the mint price ("Free" when 0), and a **Mint** button that calls the collection's `mint()` through your wallet with exactly `mintPrice` as value. The genesis collection is always pinned first. Collections whose metadata is missing or unreachable get the same deterministic generated avatar as token cards.

**Submit your own collection.** The form on the market page takes a name, symbol, image URL, description, max supply, and mint price in ETH (0 = free). Unless you paste your own hosted metadata URL, the browser builds the metadata JSON `{name, description, image}` and carries it as a `data:application/json;base64` URI. One wallet signature on `createCollection(...)` deploys your own `RantauCollection` with you as creator — and it appears in the grid automatically. Listings are **not reviewed or curated**: that is the honest consequence of a factory with no privileged functions, and the UI says so; always check a collection's creator address before minting. Paid-mint proceeds accumulate inside the collection contract and can be withdrawn only by its creator (`withdraw()`).

**Design notes (honest simplifications).** Each collection is a minimal hand-written ERC-721 (no external dependencies, paste-able into Remix). Every token in a collection returns the **same single collection metadata JSON** from `tokenURI()` — there are no per-token images or attributes, and **no on-chain royalties** in this version. Minting requires the exact price (`msg.value == mintPrice`) and respects the hard supply cap; token IDs start at 1.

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

Deploy: the live site is published to GitHub Pages from the `gh-pages` branch (a local production build of `main`). A GitHub Actions workflow for the same job exists but is currently held outside the repo, because the automation token on the build machine lacks the `workflow` OAuth scope needed to push workflow files; publishing `dist/` to `gh-pages` is the equivalent path and is what the live site uses.

## Architecture

- `src/lib/ammora.ts` — SDK integration: deployment catalog, V4 core verification, Config reads via `ammoraLaunchConfigRegistryV4Abi`, launch event scanning, curve state/quote via `ammoraLaunchPoolV4Abi`, predicted launches, graduation math, and the factory's creator-metadata reads (`creatorMetadataURI`, `curveForToken`, `tokenForCurve`).
- `src/lib/metadata.ts` — token metadata resolution: URI normalization (https / ipfs / data:), JSON fetching + parsing, per-token image cache, the Create Token data-URI builder, and the deterministic generated-avatar palette.
- `src/lib/wallet.ts` — wallet connection via `window.ethereum` (connect, switch/add GIWA Sepolia, balance), transaction sending and receipt waiting. The wallet is the only signer; RantauPad never sees a private key.
- `src/lib/nft.ts` — NFT market integration: the RantauFactory / RantauCollection addresses + ABIs, collection reads (through the same paced public client), and the WETH wrap/unwrap ABI.
- `contracts/` — the NFT market contracts (`RantauFactory.sol`, `RantauCollection.sol`), a Remix-ready flattened package, and the deploy guide used to launch them from the creator's own wallet.
- `src/App.tsx` — UI: header/wallet, hero + activity ticker, live network, launch card grid, NFT market (collection grid + submit form), curve inspector (meter + trade), wrap ETH, create token (checklist + fee preview + image/metadata modes), creator tools, proof + reviewer guide.
- `scripts/verify-deployment.mjs` — the same keyless checks as the live panel, runnable in CI/terminal.

Example operator wallet referenced in planning docs (Config owner example, **not** used by this app for any transaction): `0xd4862fc3c5f156791d48f2d5e90923c2eca0f1a2`.

## Limitations (honest)

- **SDK V3/V4 split:** `ALCClient`'s config catalog (`listConfigs`/`getConfig`) targets the segmented-V3 registry and cannot decode the V4 auto-route registry (verified empirically — decoding reverts/mismatches). RantauPad therefore reads V4 Configs and curves through the SDK's exported V4 ABIs (`ammoraLaunchConfigRegistryV4Abi`, `ammoraLaunchFactoryV4Abi`, `ammoraLaunchPoolV4Abi`) and SDK helpers (`verifyAmmoraV4CoreAtBlock`, `getAmmoraV4PredictedLaunchAtBlock`). The atomic first-buy planner (`planExistingConfigAtomicFirstBuy`) belongs to the portable/custom-deployment surface, so Create Token launches without an atomic first buy; users buy on the curve right after launch instead.
- **Runtime hash pinning is partial in SDK 0.3.9:** `verifyAmmoraDeploymentRuntime` with `giwaSepoliaAutoRouteRuntimeHashes` stops at the fee-policy contract (`0x17B44C14F640fD429740FA3220f47a567c62725C`), whose hash is not in that map. The app relies on V4 core binding verification + live registry reads, and the verify script reports this openly.
- **First buy / settlement asset:** trades and first buys settle in **WETH**; native ETH covers gas and the pool creation fee only. The UI never relabels WETH as ETH.
- **Public RPC latency:** the public GIWA RPC can take >10 s per call from some regions; reads use a 60 s timeout and the launches scan is chunked, but first paint can be slow on a cold connection.
- **Bundle size:** the production JS chunk is ~666 kB (the SDK is comprehensive); acceptable for a testnet demo, code-splitting is future work.
- Launch metadata URIs are passed through to the factory as given. Card artwork is fetched client-side from the metadata pointers, so a metadata host without CORS headers can make an image fall back to the generated avatar even though the URI is valid; ipfs resolution depends on the public gateway.
- In Create Token's Data-URI mode only the metadata JSON is embedded on-chain (as the launch metadata string); the image bytes are not — the image stays hosted at the URL provided. Very long data URIs (e.g. an embedded `data:image` picture) make for large launch calldata and are not recommended.
- Creator metadata is keyed by **curve** on the factory (`setCreatorMetadataURI(curve, uri)`), not by token address; Creator Tools resolves the pair for you.
- No graduation/migration execution button: the meter reports state; migration itself is intentionally out of scope for this submission.

## Credits

Built with the [Ammora SDK](https://www.npmjs.com/package/@ammora-protocol/sdk) and [Ammora Docs](https://docs.ammora.org/) on [GIWA](https://giwa.io) Sepolia. "Rantau" is the Minangkabau tradition of venturing out to build something of your own — a small touch of West Sumatra in the footer.

Independent project for the Ammora Builder Mission; not affiliated with Ammora or GIWA.
