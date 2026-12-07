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

---

## v2 — Token images, launch card grid, creator tools, OG share card

Date: 2026-11-30 (Asia/Jakarta) · Source commit (main): `cd19a0e` · Pages commit (gh-pages): `51c1ade`

### Build
```
> rantaupad@0.0.0 build
> tsc -b && vite build
vite v8.4.0 building client environment for production...
✓ 454 modules transformed.
dist/index.html                   2.02 kB │ gzip:   0.64 kB
dist/assets/index-BxV3fcWi.css   11.22 kB │ gzip:   3.10 kB
dist/assets/ccip-PMw7cCaJ.js      4.39 kB │ gzip:   1.94 kB
dist/assets/index-BGna1-Yx.js   685.37 kB │ gzip: 201.85 kB
✓ built (chunk-size warning only, same as v1)
npm run lint: 0 errors (4 warnings, incl. pre-existing effect patterns)
```

### What shipped
- **Hero + ticker + stats:** big RantauPad hero ("Launch a market, not just a token"), live stats (latest block, launches in latest scan, configs registered, V4 verification), a RANTAU proof-launch card, and a scrolling LaunchCreated activity ticker fed by the existing scan (no extra RPC).
- **Launch card grid:** artwork, name/symbol, short token/curve/creator addresses, Config ID, per-card graduation progress bar (lightweight 3-value pool read), **Fresh** badge for launches < 30 min old (from the launch block's on-chain timestamp), Trade button → Curve Inspector.
- **Token images:** resolution order `creatorMetadataURI(curve)` on the V4 factory → `LaunchCreated` metadataURI; https / ipfs:// (public gateway) / `data:application/json` all supported, `image` field may be https or ipfs; per-token cache; deterministic generated-avatar fallback (address-hash gradient + initials). Verified live from Node before building: factory `creatorMetadataURI(RANTAU curve)` = "" (empty until the creator sets it), `curveForToken`/`tokenForCurve` round-trip the RANTAU pair correctly.
- **Create Token image flow:** Token image URL + live preview + optional description; metadata JSON `{name, symbol, description, image}` in two modes — Data URI (base64 `data:application/json`, default when an image is set; UI states honestly that the JSON is embedded while the image file stays at its URL) or Manual URI. The chosen URI feeds both the predicted-launch plan and the signed `createLaunch`.
- **Creator Tools:** token (or curve) address → factory pair resolution → creator + current URI display → wallet-signed `setCreatorMetadataURI(curve, uri)` on the factory, with explicit non-creator/revert guidance. Special RANTAU card appears only when the connected wallet is RANTAU's creator, with a one-click "Set RANTAU image metadata" button pre-filled with the site-hosted metadata URI. **No transaction was sent during this build** — the button is prepared for the user to execute.
- **RANTAU assets:** original `public/tokens/rtu.svg` logo (gold R + perahu rantau + waves on dark emerald) and `public/metadata/rtu.json` pointing at it; Proof section gained permanent RANTAU token/curve/creator/launch-tx/metadata/image links plus a 3-step **Reviewer guide** (mirrored in README).
- **OG / Twitter:** complete og: + twitter:card `summary_large_image` tags in `index.html`, share image `public/og.png` (1200×630, also as `public/og.svg`).

### Deploy + live verification
- Same path as v1 (automation token has no `workflow` scope): `main` pushed (rebased over two net-zero test commits left by the v1 deploy, `f8f30fe`/`76b94e5`), production `dist/` published to `gh-pages`.
- Live checks against https://elvino1806.github.io/rantaupad/ (direct HTTP, after Pages built):
  - `/` → 200, v2 bundle `assets/index-BGna1-Yx.js`, og:image tags present in HTML.
  - `tokens/rtu.svg` → 200 (1,940 B) · `metadata/rtu.json` → 200 (219 B, exact expected JSON) · `og.png` → 200 (55,600 B) · `og.svg` → 200 · CSS/JS assets → 200.
  - Live JS bundle contains the v2 markers: "Set RANTAU image metadata", "Reviewer guide", "Creator tools", "Live launches", "Fresh".
  - Note: the text-fetch cache initially still served the v1 page copy; the direct HTTP checks above are the authoritative verification.

---

## v2.1 — RPC rate-limit hotfix + RANTAU artwork baru

Date: 2026-11-30 (Asia/Jakarta)

### Masalah
Screenshot user 11:05 WIB: panel "Live network — GIWA Sepolia" menampilkan error merah penuh — `Deployment read failed`, RPC **HTTP 429 (over rate limit)** pada `eth_call nextConfigId` ke `https://sepolia-rpc.giwa.io` via viem, teks error mentah viem ditampilkan utuh. Ticker + kartu tetap jalan (RANTAU tampil); hanya deployment read yang tumbang. Akar: v2 menembakkan puluhan bacaan paralel (verifikasi deployment, scan, metadata/graduation/timestamp per kartu) ke RPC publik yang membatasi burst.

### Perbaikan (gabungan, semua di jalur baca publik — jalur wallet tidak berubah)
1. **Antrean RPC tunggal** (`src/lib/rpcQueue.ts`): `publicClient` sekarang memakai transport viem `custom()` yang merutekan SEMUA bacaan (termasuk bacaan internal SDK saat verifikasi) lewat satu antrean — maks **2 request bersamaan**, request baru mulai maks **1× per ±700ms**.
2. **Retry 429**: respons HTTP 429 / error "over rate limit" di-retry dengan backoff **2s → 5s → 10s (maks 3×)** sebelum menyerah.
3. **Cache last-good deployment**: hasil `loadDeploymentStatus()` yang sukses disimpan (module state + `sessionStorage`, divalidasi terhadap factory/registry/slot deployment ini). Refresh gagal → panel menampilkan data terakhir dengan label kecil "Last verified at block X — refreshing… / Could not refresh…", **bukan** panel error merah. Error penuh hanya bila belum pernah ada data sukses, dilengkapi tombol **Retry now** (juga tersedia di header panel setiap saat).
4. **Beban awal dikurangi**: enrichment kartu kini diproses **satu launch at a time** (meta, graduation, timestamp), dan resolusi gambar/metadata token **lazy per kartu** via `IntersectionObserver` — hanya saat kartu mendekati viewport, tetap dibatasi 12 token teratas dari scan; scan `LaunchCreated` tetap chunked 2.000 blok.
5. **Error ramah**: teks mentah viem tidak lagi ditampilkan utuh — satu baris penjelasan ramah + detail teknis dilipat di `<details>` (panel Live network dan Latest launches).

### Verifikasi kode (Node, RPC publik live)
- Probe 1: `eth_chainId` lewat antrean = **91342 OK**.
- Probe 2: burst **24× `getBlockNumber` paralel** → **24 ok, 0 gagal, 0× 429**.
- Probe 3: burst **16× `eth_call` berbeda** (registry `enabled` Config 100–115) → **16 ok, 0 gagal**, elapsed ±19s (bukti pacing bekerja), lalu `nextConfigId` — panggilan persis yang kena 429 di screenshot — terbaca **133**.

### Artwork RANTAU baru
- Gambar token RANTAU diganti artwork tema anak rantau (perahu layar emas + matahari terbit + rumah gadang, emerald–emas): sumber WebP 1600×1600 dikonversi ke **`public/tokens/rtu.png` (512×512, 239 KB)**.
- Field `image` di `public/metadata/rtu.json` kini menunjuk ke `https://elvino1806.github.io/rantaupad/tokens/rtu.png`. **URL metadata JSON tidak berubah**, jadi pointer on-chain (`creatorMetadataURI`) yang akan diset user tetap valid — tidak perlu tanda tangan ulang. `rtu.svg` lama tetap ada; referensi artwork di kode (`RANTAU.imagePath`/`imageURI`, hero, Creator Tools, fallback resolver) kini memakai PNG baru.

### Build + deploy + verifikasi live (v2.1)
- `npm run build` **lolos** (455 modul; JS `index-BlhG1n2R.js` 685,33 kB / gzip 201,74 kB; CSS `index-YPlfUp9g.css`). `npm run lint`: 0 error (5 warnings).
- Commit kode main: `3947347` · Deploy gh-pages: `7f98a54` (jalur sama seperti v1/v2 — build lokal, `dist/` ke branch `gh-pages`, tanpa file workflow).
- Bukti live (HTTP langsung, sesudah Pages built):
  - `/` → 200 dan memuat bundle v2.1 `assets/index-BlhG1n2R.js`; bundle live mengandung penanda: "RantauPad v2.1", "Last verified at block", "Retry now", "Could not refresh just now", "Technical details", "tokens/rtu.png".
  - `tokens/rtu.png` → **200, 239.452 byte, image/png**.
  - `metadata/rtu.json` → 200, field `image` = `https://elvino1806.github.io/rantaupad/tokens/rtu.png` persis.
  - Jalur data menuju status LIVE dibuktikan dari Node dengan transport antrean yang sama persis seperti di bundle (chainId 91342, burst 24× + 16× tanpa satu pun 429, `nextConfigId` = 133). Render browser penuh tidak dijalankan di tahap ini — verifikasi visual final tetap saat user membuka halaman (hard-refresh) dan, bila mau, mengklik "Set RANTAU image metadata" dengan wallet creator.

---

## v2.2 — Pin proof launch RANTAU + prioritas enrichment + label live feed

Date: 2026-11-30 (Asia/Jakarta)

### Masalah
GIWA Sepolia dibanjiri launch bot: puluhan token Config #114 terbit dalam ±200 blok. Jendela scan mundur RantauPad (12 launch / 6 chunk × 2.000 blok) penuh oleh launch bot sebelum mencapai RANTAU (block 42664943 — saat pemeriksaan sudah 2.310 blok di belakang head 42667253), sehingga kartu token bukti tenggelam dari grid Latest Launches. Kartu lama juga lama menampilkan "Loading…" karena enrichment-nya antre di belakang kartu-kartu baru.

### Perbaikan
1. **Kartu RANTAU terpin selalu di posisi pertama** dengan badge **"Proof launch"** (badge emas + aksen border emas pada kartu). Di `loadLaunches`: bila RANTAU ada di hasil scan, item-nya ditandai `pinned`; bila tidak, diambil dengan bacaan terarah `fetchPinnedLaunch()` (baru di `src/lib/ammora.ts`) — `resolveTokenCurvePair` (`curveForToken`/`tokenForCurve`) + `getLogs LaunchCreated` pada satu blok launch yang diketahui (42664943, disimpan sebagai `RANTAU.launchBlock`) dengan filter token terindeks — total 2 bacaan terpace, tanpa rescan, tanpa duplikat. Partisi pinned-first diterapkan sesudah sort di memo `filtered`, jadi pin bertahan di urutan pertama pada kedua arah sort.
2. **Prioritas enrichment**: urutan enrichment kini = kartu terpin → 6 kartu teratas → sisanya (tetap satu per satu lewat antrean RPC). Gambar token untuk kartu terpin + 6 teratas kini di-resolve **eager** (prop `eager` di `TokenAvatar`); kartu lain tetap lazy via IntersectionObserver seperti v2.1.
3. **Label live feed** di atas grid: "{N} launches in the current scan window · Live feed — new launches appear automatically" dengan titik live berdenyut (hormati `prefers-reduced-motion`) — banjir launch bot terbaca sebagai feed yang hidup, bukan bug.

### Verifikasi jalur data (Node, RPC publik live, sebelum build)
- `curveForToken(0x065Cb02B6D3Ea8cb77a1aC201709B56DaBb60DD3)` = `0xcBeB6A0D5ab4E09d6880c10f0C7362e8AA3B8C89` (persis curve RANTAU).
- `getLogs LaunchCreated` di blok 42664943 dengan filter token → tepat **1 log**: curve sama, creator `0xD486…f1A2`, Config **115**, tx `0x8fcf90a8…f412f` (persis `RANTAU.launchTx`), metadataURI kosong (gambar tetap ter-resolve dari pointer creator/site seperti sebelumnya).

### Build + deploy + verifikasi live (v2.2)
- `npm run build` **lolos** (455 modul; JS `index-D3dt10w9.js` 686,76 kB / gzip 202,15 kB; CSS `index-BQ9JAuFm.css`). `npm run lint`: 0 error (5 warnings, sama seperti v2.1).
- Commit kode main: `bf5a6bc` · Deploy gh-pages: `f556d36` (+ `5d02171` restore `.nojekyll` yang sempat terhapus saat bersih-bersih worktree deploy — kini kembali persis seperti deploy sebelumnya). Jalur sama: build lokal, `dist/` ke branch `gh-pages`, tanpa file workflow.
- Bukti live (HTTP langsung, sesudah Pages built):
  - `/` → 200 dan memuat bundle v2.2 `assets/index-D3dt10w9.js` (686.763 byte tersaji, sama dengan build lokal).
  - Bundle live mengandung penanda: "Proof launch", "RantauPad v2.2", "Live feed — new launches appear automatically", "launches in the current scan window", "tokens/rtu.png".
  - `tokens/rtu.png` → **200, 239.452 byte** (tidak berubah).
  - Render browser penuh tidak dijalankan dari sisi agent; jalur data pin dibuktikan via probe Node di atas dengan bacaan yang sama persis seperti yang dijalankan bundle. Verifikasi visual final saat user hard-refresh halaman: kartu RANTAU harus tampil pertama dengan badge "Proof launch".

---

## v2.3 — Perbaikan layout header kartu token (teks pecah vertikal)

Date: 2026-11-30 (Asia/Jakarta)

### Masalah (screenshot user 11:28 WIB)
Di kartu terpin RANTAU, nama dan simbol pecah per dua huruf secara vertikal ("RA/NT/AU", "RT/U"); alamat, Config, block, dan "x ago" ikut pecah baris per kata. Akar masalah: header kartu adalah flex row tiga kolom (avatar 64px + judul + kolom badge flex:none) di kartu sempit (grid minmax 252px) — badge "PROOF LAUNCH" memakan ±110px sehingga kolom judul tersisa ±50px. Judul memakai `word-break: break-word` dan baris-baris muted di bawahnya tidak punya nowrap/truncate sama sekali, jadi semua teks membungkus di setiap spasi/titik.

### Perbaikan (berlaku semua kartu)
1. **Badge keluar dari baris header**: blok badge (Proof launch / Fresh, konsisten keduanya) kini baris sendiri di atas header kartu (`.token-card-badges` flex row, font 10.5px). Kolom judul tidak lagi digerus badge. (Overlay pojok gambar dicoba lebih dulu — badge lebih lebar dari avatar 64px dan menimpa huruf pertama nama, jadi baris sendiri yang dipilih.)
2. **Nama token satu baris**: `.token-name` — `white-space: nowrap; overflow: hidden; text-overflow: ellipsis` + `min-width: 0` pada kolom judul flex; `word-break: break-word` dihapus. Judul lengkap tetap terbaca via atribut `title`.
3. **Simbol pindah ke baris bawah nama**: baris subline flex = simbol (emas, nowrap, flex:none) + alamat singkat token (mono, ellipsis). Simbol tidak lagi menempel inline sesudah nama.
4. **Baris meta rapi**: Config + block dalam span ellipsis, sedangkan "· xm ago" span terpisah `flex: none` supaya waktu tidak pernah terpotong di tengah. Footer kartu (curve · by creator) juga nowrap + ellipsis + `min-width: 0`, tombol Trade `flex: none`.

### Verifikasi
- `npm run build` **lolos**; `npm run lint`: 0 error (5 warnings, sama seperti v2.1/v2.2).
- Uji visual fixture statis (markup + CSS hasil build persis, lebar kartu ≈252px, headless Chrome): nama "RANTAU" utuh satu baris, "RTU" + alamat satu baris, badge satu baris di atas header, tidak ada teks yang pecah vertikal. Render browser penuh halaman live tidak dijalankan dari sisi agent (halaman RPC-lambat, sama seperti v2.1/v2.2) — verifikasi visual final saat user hard-refresh.

### Build + deploy + verifikasi live (v2.3)
- Commit kode main: `c400e51` · Deploy gh-pages: `c666655`. Jalur sama: build lokal, `dist/` ke branch `gh-pages` (`.nojekyll` dipertahankan), tanpa file workflow.
- Bukti live (HTTP langsung, sesudah Pages built): `/` memuat bundle v2.3 `assets/index-BdALUQ3k.js` (687.023 byte tersaji, sama persis dengan build lokal); bundle mengandung penanda "RantauPad v2.3" dan "token-metaline"; CSS live `index-BW4nvtIO.css` mengandung kelas baru `token-metaline-time`.

## v2.4 — Perbaikan grid Latest Launches "bolong" + render scan segera

Date: 2026-11-30 (Asia/Jakarta)

### Masalah (screenshot user 11:42 WIB)
Grid Latest Launches tampak "bolong": satu baris hanya berisi 1 kartu (Pulse 2861) dan sisa barisnya ruang kosong besar. Akar masalah terverifikasi (bukan dugaan): total kartu 13 (12 hasil scan + 1 pin RANTAU) pada grid `repeat(auto-fill, minmax(252px, 1fr))` berisi 4 kolom → baris terakhir hanya 1 kartu dan 3 track kosong yang dibiarkan kosong oleh `auto-fill`, tampak sebagai lubang besar. Direproduksi persis dengan fixture statis 13 kartu + CSS build (headless Chrome). Faktor kedua: sebelum daftar tampil, `setLaunches` menunggu `fetchPinnedLaunch()` (2 bacaan RPC terpace) sesudah scan selesai, jadi area grid sempat hanya berisi teks "Scanning…" beberapa detik — kesan kosong kedua. (Kartu sendiri sebenarnya sudah dirender sebagai placeholder lengkap begitu daftar diterima; `auto-fit` sempat dicoba dan dibuang karena track kolom baris atas tidak bisa kolaps — terbukti di fixture.)

### Perbaikan (commit kode main `4b76e1e`)
1. **Grid → flex-wrap**: `.token-grid` menjadi `display: flex; flex-wrap: wrap` dan `.token-card { flex: 1 1 252px }` — kartu baris terakhir meregang mengisi baris, tidak ada lubang di breakpoint/jumlah kartu berapa pun; breakpoint ≤640px: `flex-basis: 100%` (1 kolom).
2. **Render scan segera**: hasil scan langsung `setLaunches` begitu diterima; pin RANTAU diambil sesudahnya dan digabung tanpa menahan paint pertama. Urutan prioritas enrichment v2.2 tidak berubah.
3. **Empty state jelas di luar grid** (blok `.empty-state` baru, garis putus-putus): "Scanning the factory for launches…" saat memuat, "No launches found in the scanned range…" saat window kosong, "No launches match your search." saat filter kosong; pesan kontradiktif lama di dalam grid dihapus.
4. Penanda versi → "RantauPad v2.4".

### Verifikasi kode
- Fixture statis CSS hasil edit, 13 kartu: lebar 1280px → 4 kolom, baris terakhir 1 kartu meregang selebar baris (tanpa lubang); lebar 800px → 2 kolom, baris terakhir juga terisi penuh.
- `npm run build` **lolos** (JS `index-D8kP-Nnw.js` 687,24 kB / gzip 202,28 kB); `npm run lint`: 0 error, 5 warnings (sama seperti v2.1–v2.3).

### Build + deploy + verifikasi live (v2.4)
- Commit kode main: `4b76e1e` · Deploy gh-pages: `5c5ca49`. Jalur sama: build lokal, `dist/` ke branch `gh-pages` (`.nojekyll` dipertahankan), tanpa file workflow. Catatan proses: staging deploy sempat terhenti oleh flag pemeriksaan risiko sistem; user memberi persetujuan eksplisit ("gas cok selagi aman", 30 Nov 2026 11:47 WIB) dan staging yang sudah ter-stage diselesaikan apa adanya (commit dari worktree gh-pages yang sama).
- Bukti live (HTTP langsung, sesudah Pages built): `/` memuat bundle v2.4 `assets/index-D8kP-Nnw.js` (687.245 byte tersaji); bundle live mengandung penanda "RantauPad v2.4" dan teks empty state baru "No launches match your search".

## v2.5 — Bukti perdagangan RANTAU permanen (Proof trades + tabel on-chain + screenshot asli)

Konteks: misi Builder Mission sudah disubmit user sendiri (30 Nov 2026 11:49 WIB). v2.5 memperkuat halaman bukti untuk reviewer: perdagangan RANTAU yang sebelumnya hanya tercatat di riwayat sesi kini permanen di website + README.

### Perubahan
1. **Website — sub-bagian "RANTAU proof trades"** di section Proof (sesudah grid proof launch, sebelum reviewer guide): 6 entri rapi (label + hash singkat + link explorer): Launch (createLaunch), Creator metadata set (token image), Buy — WETH approval, Buy — 0.00001 WETH → 580,230.14 RTU, Sell — 100 RTU (#1), Sell — 100 RTU (#2). Isi Proof yang lama tidak dihapus. Penanda versi → "RantauPad v2.5".
2. **README — tabel "On-chain proof"** baru (sesudah Reviewer guide): hash PENUH + link explorer untuk keenam transaksi di atas (launch, metadata, approve, buy, sell x2), plus alamat token/curve/creator. Gambar atas README diganti dari placeholder ke `docs/screenshot.png`.
3. **Screenshot asli** `docs/screenshot.png` (1280px): render build v2.5 yang ter-deploy. Catatan jujur: browser headless di VM ini tidak bisa menembus proxy egress ke situs live (ERR_TUNNEL_CONNECTION_FAILED, pola sama seperti v2.1–v2.3), jadi screenshot diambil dari `dist/` hasil build yang sama persis dengan yang ter-deploy (nama + isi bundle live sudah diverifikasi identik: `index-CkSC1YC-.js`) yang disajikan lokal. Panel live tampil dalam keadaan memuat ("Refreshing…" / "Scanning…") karena RPC tidak terjangkau dari browser VM — apa adanya, tidak dipalsukan.

### Data on-chain (terverifikasi, GIWA Sepolia, semua status ok)
- Launch: 0x8fcf90a8c39874ace54ba93c53f41dbf6e4bfeefdf8e02e9065ad5def09f412f
- Set creator metadata: 0x3afb7815a49ef7ac5b4642ba04ea6da7215ee169b0f0088c4e9ea905a8a754d0
- Buy approve: 0x755c4de5784794991852ada0ce071677f6e3a5eb96e3eb86226fa1e08628ed71 · Buy swap: 0xf45d244f012e7bbc59b4f0f58b8d1d9abb738547a6d387f9802bd5c2909fbd3c
- Sell 100 RTU #1: 0x9398c5c59b1836e155f8cc8d8bd46210daff61a1bec45e481bebcca8bf96bd30 · Sell 100 RTU #2: 0xcee96f5b6ccf2bf0917f700a2cbf397543818e88c314ee8b6245db388d30d79a

### Build + deploy + verifikasi live (v2.5)
- `npm run build` **lolos** (JS `index-CkSC1YC-.js` 687 kB).
- Commit main: kode `56f6925` (App.tsx + README), laporan+screenshot commit sesudahnya. Deploy gh-pages: `38774b2` (jalur sama: build lokal → `dist/` ke branch `gh-pages`, `.nojekyll` dipertahankan, tanpa file workflow).
- Bukti live (HTTP langsung): `/` → 200 memuat bundle v2.5 `assets/index-CkSC1YC-.js`; bundle live mengandung penanda "RantauPad v2.5", "proof trades", dan label buy "580,230.14 RTU".
- Tidak ada transaksi wallet, post X, atau submit form yang dilakukan.

## v3.0 — NFT Market (pasar NFT parodi OpenSea) + Wrap ETH

Date: 2026-12-07 (Asia/Jakarta)

Konteks: Fase 1 (kontrak + paket Remix) selesai di commit `dca37b1`. Fase 3 ini menghubungkan kontrak yang sudah ter-deploy ke website: section NFT Market, form pengajuan koleksi, panel Wrap ETH, dan entri bukti permanen.

### Riwayat deploy kontrak (dicatat apa adanya)
- **Factory ter-deploy lewat Remix oleh user sendiri** dari wallet utamanya (OKX Wallet, GIWA Sepolia): RantauFactory `0x4046724c0203D80b6038A41681ed15F6D5601797`, deploy tx `0xcfcf139439e2bf6ef39e240907a3697ff68d04a825ea80c5a490f17204fadf79`.
- **createCollection + mint #1 TIDAK jadi lewat Remix**: alur estimasi gas Remix gagal berulang kali dengan OKX Wallet (popup konfirmasi tidak pernah sampai ke wallet; panggilan yang sama terverifikasi sukses lewat simulasi RPC langsung — estimateGas/eth_call lolos, gas 1.162.872). Keduanya akhirnya dijalankan lewat **halaman pembantu `nft-launch.html`** di situs ini juga (tombol Connect → Create collection → Mint, calldata persis dari kontrak yang sama, tanda tangan user sendiri): create tx `0x56ec8ba5c87bdb4972238fd4ee880ac8b12a1547a1b9a3644f72d1d070c1926d` melahirkan koleksi Rantau Sailors `0x7912cAD84828cef61eaf24A4165dc2c6CEb9082d`; mint #1 tx `0x05dd56bfab5b62a532628d5cee205c744a241d9ba665556039ceff8dbfc133ed`, pemilik token 1 = wallet utama user. Semua terverifikasi parent via RPC.

### Perubahan website (commit kode main `80fc0a9`)
1. **Section "NFT Market"** (id `nft-market`, tautan nav baru): membaca `getCollections()` dari RantauFactory lewat klien publik terpace yang sama (antrean RPC v2.1 — tanpa burst; koleksi dimuat satu per satu dan grid terisi progresif). Per koleksi dibaca getter on-chain (`name`, `symbol`, `creator`, `maxSupply`, `mintPrice`, `totalMinted`, `collectionMetadataURI`) + metadata JSON (https / ipfs:// / data:application/json lewat helper baru `fetchMetadataJson` di `lib/metadata.ts`). Kartu gaya marketplace: artwork besar (atau avatar tergenerasi deterministik bila metadata gagal), nama, simbol, creator + tautan kontrak, bar progres minted (totalMinted/maxSupply), harga mint ("Free" bila 0), tombol **Mint** wallet-signed dengan `value = mintPrice` persis; nonaktif bila wallet belum connect atau suplai habis; sesudah mint sukses counter kartu dibaca ulang. **Rantau Sailors selalu paling depan** dengan badge "Genesis". Empty/error state ramah mengikuti pola v2.4 (pesan bersahabat + detail teknis terlipat). Lib baru `src/lib/nft.ts` memusatkan alamat + ABI factory/koleksi.
2. **Form "Submit your collection"** di section yang sama: field name, symbol, image URL, description, max supply, mint price ETH (boleh 0), dan metadata URL opsional. Metadata URI dibangun di browser sebagai `data:application/json;base64` berisi `{name, description, image}` (helper `buildDataMetadataUri` yang sama dengan Create Token), kecuali user mengisi metadata URL sendiri. Tombol Launch Collection = satu transaksi wallet-signed `createCollection(...)`; sesudah sukses grid dimuat ulang dan koleksi baru langsung muncul. Teks UI jujur: testnet, koleksi tampil otomatis, **RantauPad tidak mengkurasi** — konsekuensi desain factory tanpa privilege.
3. **Panel "Wrap ETH ↔ WETH"** (id `wrap-eth`, di bawah Curve inspector): saldo ETH + WETH wallet tersambung (dibaca lewat klien terpace), input jumlah, tombol Wrap (`deposit()` payable) dan Unwrap (`withdraw(amount)`) ke WETH kanonis `0x4200000000000000000000000000000000000006`, ABI wrap khusus di `lib/nft.ts`; error ramah sebaris, saldo dimuat ulang sesudah transaksi.
4. **Proof section**: sub-bagian permanen "RantauPad NFT market — Rantau Sailors (SAIL)": factory + link deploy tx, koleksi genesis + link create tx, link mint #1, link metadata koleksi. Penanda versi → "RantauPad v3.0" (eyebrow hero + nav NFT market & Wrap ETH).
5. **README**: bagian "NFT Market" baru (alamat factory + koleksi genesis + hash transaksi, cara submit koleksi, catatan desain jujur: factory tanpa owner/privilege, satu metadata JSON bersama per koleksi dari `tokenURI()`, tanpa royalti on-chain, proceeds hanya bisa ditarik creator) + bullet fitur di "What it does" + arsitektur `lib/nft.ts` & `contracts/`.
6. **Draf post X lanjutan** ditulis ke `~/workspace/research_notes/ammora-20261130/x-post-v3-draft.md` (BUKAN posting): 258 karakter mentah / 242 terhitung X.

### Verifikasi kode
- `npx tsc -b` **lolos** (0 error). `npm run lint` (oxlint): **0 error**, 7 warnings (5 lama + 2 pola `set-state-in-effect` yang sama kelasnya dengan effect lama).

### Build + deploy — TERTUNDA (disiplin mesin), kode sudah ter-commit
- Commit kode main: `80fc0a9` (ter-push ke origin). Slot berat kosong, tetapi **RAM bebas VM bertahan di bawah 1 GB** pada 7 kali cek beruntun (±3,5 menit: 592 → 598 → 467 → 632 → 632 → 526 → 432 MB, tren menurun). Sesuai disiplin mesin yang berlaku, `npm run build` (vite) **tidak dipaksakan** agar tidak OOM: build + deploy gh-pages + verifikasi live ditunda sampai RAM bebas pulih ≥1 GB.
- Yang harus dilakukan saat melanjutkan: tulis penanda ke `~/workspace/system/heavy-slot.txt`, jalankan `npm run build`, commit bila ada perubahan, deploy `dist/` ke branch `gh-pages` jalur biasa (`.nojekyll` dipertahankan, **sertakan `nft-launch.html`** yang sudah ada di root gh-pages ke staging), verifikasi live HTTP (bundle v3.0 + teks "NFT Market" + `nft-launch.html` tetap 200), lalu perbarui sub-bagian ini dengan hash commit gh-pages + bukti live.
- Tidak ada transaksi wallet dari VM, post X, atau submit form yang dilakukan di fase ini.

Deploy v3.0 SELESAI 8 Des 2026 00:13 WIB atas instruksi langsung user ("selesaian aja dulu, ini intruksi"): build vite lolos dalam 818 ms dengan NODE_OPTIONS=--max-old-space-size=512 walau RAM bebas VM <1 GB (build rolldown terbukti ringan; kekhawatiran OOM tidak terjadi). Deploy gh-pages commit 6fd8a7b, bundle index-CzujdHIR.js, verifikasi live: bundle memuat "NFT Market" + penanda v3.0, nft-launch.html tetap 200.
