import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { encodeFunctionData, isAddress, parseEther, parseUnits, type Address, type Hex } from 'viem';
import {
  BLOCKED_CONFIG, CHAIN_ID, EXPLORER, FACTORY, RANTAU, SDK_VERSION, WETH, ZERO,
  ammoraLaunchFactoryV4Abi, ammoraLaunchPoolV4Abi, erc20Abi,
  explorerAddr, explorerTx, fmtUnits, graduationOf, loadBlockTimestamp, loadConfig, loadCreatorMetadataURI, loadCurveState,
  loadCachedDeploymentStatus, loadDeploymentStatus, loadLaunchGraduation, loadTokenMeta, fetchLatestLaunches, fetchPinnedLaunch, predictLaunch, publicClient, quoteCurve, readAllowance,
  rememberDeploymentStatus, resolveTokenCurvePair,
  shortAddr, type CurveState, type DeploymentStatus, type Launch, type LaunchConfig,
} from './lib/ammora';
import { avatarFor, buildDataMetadataUri, fetchMetadataJson, looksLikeUri, normalizeUri, resolveLaunchImage, type TokenMetadataJson } from './lib/metadata';
import {
  GENESIS_COLLECTION, GENESIS_CREATE_TX, GENESIS_METADATA_URI, GENESIS_MINT1_TX, NFT_FACTORY, NFT_FACTORY_DEPLOY_TX,
  loadCollection, loadCollectionAddresses, loadTotalMinted, nftCollectionAbi, nftFactoryAbi, wethWrapAbi,
  type NftCollection,
} from './lib/nft';
import { connectWallet, fmtEth, hasWallet, refreshWallet, sendWalletTx, waitReceipt, type WalletState } from './lib/wallet';
import './App.css';

interface TxRecord { label: string; hash: Hex }

export default function App() {
  const [wallet, setWallet] = useState<WalletState | null>(null);
  const [walletErr, setWalletErr] = useState('');
  const [status, setStatus] = useState<DeploymentStatus | null>(() => loadCachedDeploymentStatus());
  const [statusNote, setStatusNote] = useState('');
  const [statusRawErr, setStatusRawErr] = useState('');
  const [statusLoading, setStatusLoading] = useState(false);
  const [launches, setLaunches] = useState<Launch[]>([]);
  const [launchErr, setLaunchErr] = useState('');
  const [loadingLaunches, setLoadingLaunches] = useState(false);
  const [search, setSearch] = useState('');
  const [sortAsc, setSortAsc] = useState(false);
  const [showAllLaunches, setShowAllLaunches] = useState(false);
  const [selectedCurve, setSelectedCurve] = useState('');
  const [txs, setTxs] = useState<TxRecord[]>([]);

  const recordTx = useCallback((label: string, hash: Hex) => {
    setTxs((t) => [{ label, hash }, ...t].slice(0, 6));
  }, []);

  const doConnect = async () => {
    setWalletErr('');
    try { setWallet(await connectWallet()); }
    catch (e) { setWalletErr(e instanceof Error ? e.message : String(e)); }
  };

  // Refresh the deployment read; on failure keep the last good data (cache)
  // on screen with a small note instead of a full red error panel.
  const refreshStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const s = await loadDeploymentStatus();
      rememberDeploymentStatus(s);
      setStatus(s);
      setStatusNote('');
      setStatusRawErr('');
    } catch (e) {
      if (loadCachedDeploymentStatus()) {
        setStatusNote('Could not refresh just now — the public RPC is busy (rate limit). Showing the last verified data.');
      } else {
        setStatusRawErr(e instanceof Error ? e.message : String(e));
      }
    }
    setStatusLoading(false);
  }, []);

  useEffect(() => { refreshStatus(); }, [refreshStatus]);

  const loadLaunches = useCallback(async () => {
    setLoadingLaunches(true); setLaunchErr('');
    try {
      const list = await fetchLatestLaunches(12, 6);
      // Render the scan results immediately: every card is a complete
      // placeholder from its LaunchCreated event (generated avatar, token /
      // curve / creator addresses, Config, block) and enrichment fills the
      // name, artwork and graduation in place — the grid never waits empty.
      // Pin the RantauPad proof launch (RANTAU): the Config #114 bot flood
      // can push it thousands of blocks out of the scan window, so when it is
      // not in the scan it is fetched with two targeted reads and merged in
      // afterwards, without holding up the first paint of the scan results.
      const inScan = list.findIndex((l) => l.token.toLowerCase() === RANTAU.token.toLowerCase());
      let merged = list;
      if (inScan >= 0) {
        merged = list.map((l, i) => (i === inScan ? { ...l, pinned: true } : l));
        setLaunches(merged);
      } else {
        setLaunches(list);
        const pinnedLaunch = await fetchPinnedLaunch();
        if (pinnedLaunch) {
          merged = [pinnedLaunch, ...list];
          setLaunches(merged);
        }
      }
      // Enrich one launch at a time — every read is paced by the RPC queue,
      // and firing all cards at once is what tripped the rate limit in v2.
      // Priority order: the pinned proof launch first, then the 6 newest
      // cards, then the rest of the grid.
      // Token artwork is NOT resolved here: each card resolves its image
      // lazily when it scrolls into view (see TokenAvatar), except the
      // pinned + top cards, which resolve eagerly.
      const pinnedItem = merged.find((l) => l.pinned);
      const rest = merged.filter((l) => !l.pinned);
      const enrichOrder = [...(pinnedItem ? [pinnedItem] : []), ...rest.slice(0, 6), ...rest.slice(6)];
      for (const l of enrichOrder) {
        const patch = (partial: Partial<Launch>) =>
          setLaunches((prev) => prev.map((p) => (p.token === l.token ? { ...p, ...partial } : p)));
        try { const m = await loadTokenMeta(l.token); patch({ name: m.name, symbol: m.symbol }); } catch { /* keep scanning */ }
        try { const g = await loadLaunchGraduation(l.curve); patch({ graduation: g }); } catch { /* keep scanning */ }
        try { const ts = await loadBlockTimestamp(l.blockNumber); patch({ timestamp: ts }); } catch { /* keep scanning */ }
      }
    } catch (e) { setLaunchErr(e instanceof Error ? e.message : String(e)); }
    setLoadingLaunches(false);
  }, []);

  useEffect(() => { loadLaunches(); }, [loadLaunches]);

  useEffect(() => {
    if (wallet) refreshWallet(wallet.address).then(setWallet).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [txs.length]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = q
      ? launches.filter((l) => [l.token, l.curve, l.creator, l.configId.toString(), l.name ?? '', l.symbol ?? ''].some((v) => v.toLowerCase().includes(q)))
      : [...launches];
    base.sort((a, b) => (sortAsc ? (a.blockNumber < b.blockNumber ? -1 : 1) : a.blockNumber < b.blockNumber ? 1 : -1));
    // The pinned proof launch always leads the grid, whatever the sort order.
    return [...base.filter((l) => l.pinned), ...base.filter((l) => !l.pinned)];
  }, [launches, search, sortAsc]);

  return (
    <div className="page">
      <header className="header">
        <div className="brand">
          <div className="logo">RP</div>
          <div>
            <h1>RantauPad</h1>
            <p className="tagline">Launch a market, not just a token — on GIWA, powered by the Ammora SDK.</p>
          </div>
        </div>
        <div className="wallet-box">
          {wallet ? (
            <div className="wallet-info">
              <span className={wallet.chainId === CHAIN_ID ? 'dot ok' : 'dot bad'} />
              <span>{shortAddr(wallet.address)}</span>
              <span className="muted">{fmtEth(wallet.balance)} ETH testnet</span>
              <span className="muted">chain {wallet.chainId}</span>
            </div>
          ) : (
            <button className="btn gold" onClick={doConnect} disabled={!hasWallet()}>
              {hasWallet() ? 'Connect Wallet' : 'No wallet detected'}
            </button>
          )}
          {walletErr && <p className="err">{walletErr}</p>}
        </div>
      </header>

      <nav className="topnav" aria-label="Sections">
        <a href="#latest-launches">Launches</a>
        <a href="#nft-market">NFT market</a>
        <a href="#curve-inspector">Trade</a>
        <a href="#wrap-eth">Wrap ETH</a>
        <a href="#create-token">Create token</a>
        <a href="#creator-tools">Creator tools</a>
        <a href="#proof">Proof</a>
      </nav>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">RantauPad v3.2 · GIWA Sepolia · Ammora SDK {SDK_VERSION}</p>
          <h2 className="hero-title">Launch a market,<br />not just a <span className="gold-text">token.</span></h2>
          <p className="hero-sub">Real launches from the Ammora V4 factory, token artwork from on-chain metadata, a live graduation meter, and creator tools — all read from GIWA Sepolia, all signed only by your wallet.</p>
          <div className="hero-cta">
            <a className="btn gold big" href="#create-token">Create token</a>
            <a className="btn ghost big" href="#latest-launches">Explore launches</a>
          </div>
          <div className="stat-grid">
            <div className="stat"><span className="stat-v">{status ? status.block.toString() : '…'}</span><span className="stat-k">Latest block</span></div>
            <div className="stat"><span className="stat-v">{launches.length}</span><span className="stat-k">Launches in latest scan</span></div>
            <div className="stat"><span className="stat-v">{status ? (status.nextConfigId - 1n).toString() : '…'}</span><span className="stat-k">Configs registered</span></div>
            <div className="stat"><span className="stat-v">{status ? (status.coreVerified ? 'LIVE' : 'READS OK') : '…'}</span><span className="stat-k">V4 core verification</span></div>
          </div>
        </div>
        <button className="hero-proof" onClick={() => setSelectedCurve(RANTAU.curve)} title="Inspect the RantauPad proof launch">
          <img src={`${import.meta.env.BASE_URL}${RANTAU.imagePath}`} alt="RANTAU token logo" width={92} height={92} />
          <span className="hero-proof-body">
            <span className="hero-proof-k">RantauPad proof launch</span>
            <strong>{RANTAU.name} ({RANTAU.symbol})</strong>
            <span className="muted">token {shortAddr(RANTAU.token)} · curve {shortAddr(RANTAU.curve)}</span>
            <span className="hero-proof-link">Inspect its graduation meter →</span>
          </span>
        </button>
      </section>

      {launches.length > 0 && (
        <div className="ticker" aria-label="Latest launch activity">
          <span className="ticker-label">Live launches</span>
          <div className="ticker-viewport">
            <div className="ticker-track">
              {[...launches, ...launches].map((l, i) => (
                <button key={`${l.txHash}-${i}`} className="ticker-item" onClick={() => setSelectedCurve(l.curve)} aria-hidden={i >= launches.length}>
                  <strong>{l.name ?? shortAddr(l.token)}</strong>
                  <span>{l.symbol ?? ''}</span>
                  <span className="muted">block {l.blockNumber.toString()} · Config #{l.configId.toString()}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <section className="card">
        <div className="row-between">
          <h2>Live network — GIWA Sepolia</h2>
          <button className="btn ghost" onClick={refreshStatus} disabled={statusLoading}>{statusLoading ? 'Refreshing…' : 'Retry now'}</button>
        </div>
        {!status && statusRawErr && (
          <ErrorFold
            message="The live deployment read did not go through — the public GIWA RPC is rate-limiting right now. Wait a few seconds, then retry."
            raw={statusRawErr}
          />
        )}
        {!status && !statusRawErr && <p className="muted">Reading the Ammora deployment from the SDK catalog and verifying V4 core bindings on-chain…</p>}
        {status && statusLoading && <p className="stale-note">Last verified at block {status.block.toString()} — refreshing…</p>}
        {status && !statusLoading && statusNote && <p className="stale-note">{statusNote} Last verified at block {status.block.toString()}.</p>}
        {status && (
          <div className="grid">
            <KV k="Status" v={status.coreVerified ? 'LIVE — V4 core bindings verified by SDK (verifyAmmoraV4CoreAtBlock)' : 'Reads OK, core verification failed'} />
            <KV k="Chain" v={`${status.chainId} · GIWA Sepolia · generation auto-route`} />
            <KV k="Latest block" v={status.block.toString()} />
            <KV k="Deployment slot" v={status.slot} />
            <KV k="LaunchFactory" v={status.factory} link={explorerAddr(status.factory)} />
            <KV k="ConfigRegistry" v={status.registry} link={explorerAddr(status.registry)} />
            <KV k="FirstBuyExecutor" v={status.firstBuyExecutor} link={explorerAddr(status.firstBuyExecutor)} />
            <KV k="GraduationAdapter" v={status.graduationAdapter} link={explorerAddr(status.graduationAdapter)} />
            <KV k="WETH (quote asset)" v={status.weth} link={explorerAddr(status.weth)} />
            <KV k="Configs registered" v={`next Config ID ${status.nextConfigId.toString()}`} />
            {status.coreError && <KV k="Core verify note" v={status.coreError} />}
          </div>
        )}
      </section>

      <section className="card" id="latest-launches">
        <div className="row-between">
          <h2>Latest launches</h2>
          <button className="btn ghost" onClick={loadLaunches} disabled={loadingLaunches}>{loadingLaunches ? 'Scanning…' : 'Refresh'}</button>
        </div>
        <p className="muted">Read live from <code>LaunchCreated</code> events of the Ammora V4 LaunchFactory, scanning backwards in bounded 2,000-block chunks. Artwork resolves from the token&apos;s on-chain metadata (<code>creatorMetadataURI</code>, then the launch metadata URI); tokens without artwork get a generated avatar. Select a card to inspect its graduation meter and trade it below.</p>
        <div className="row">
          <input className="input grow" placeholder="Search by token name, symbol, address, creator, or Config ID" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button className="btn ghost" onClick={() => setSortAsc((s) => !s)}>{sortAsc ? 'Oldest first' : 'Newest first'}</button>
        </div>
        {launchErr && (
          <ErrorFold
            message="Could not load the latest launches — the public RPC is busy right now. The rest of the page still works; retry in a moment."
            raw={launchErr}
          />
        )}
        {launches.length > 0 && (
          <p className="feed-label">
            <span className="live-dot" aria-hidden="true" />
            {launches.length} launches in the current scan window · Live feed — new launches appear automatically
          </p>
        )}
        {filtered.length > 0 && (
          <div className="token-grid">
            {filtered.slice(0, showAllLaunches ? filtered.length : 4).map((l, i) => (
              <LaunchCard key={l.txHash + l.token} launch={l} selected={selectedCurve === l.curve} onSelect={setSelectedCurve} priority={l.pinned === true || i < 6} />
            ))}
          </div>
        )}
        {filtered.length > 4 && (
          <div className="row">
            <button className="btn ghost" onClick={() => setShowAllLaunches((s) => !s)}>
              {showAllLaunches ? 'Show less' : `Show all ${filtered.length} launches`}
            </button>
          </div>
        )}
        {loadingLaunches && launches.length === 0 && (
          <div className="empty-state">Scanning the factory for launches…</div>
        )}
        {!loadingLaunches && launches.length === 0 && !launchErr && (
          <div className="empty-state">No launches found in the scanned range. New launches appear here automatically — try Refresh in a moment.</div>
        )}
        {!loadingLaunches && launches.length > 0 && filtered.length === 0 && (
          <div className="empty-state">No launches match your search.</div>
        )}
      </section>

      <NftMarket wallet={wallet} recordTx={recordTx} />
      <CurvePanel curveAddr={selectedCurve} onCurveChange={setSelectedCurve} wallet={wallet} recordTx={recordTx} />
      <WrapEth wallet={wallet} recordTx={recordTx} />
      <CreateToken wallet={wallet} recordTx={recordTx} />
      <CreatorTools wallet={wallet} recordTx={recordTx} />

      <section className="card" id="proof">
        <h2>Proof &amp; transparency</h2>
        <div className="grid">
          <KV k="Ammora SDK" v={`@ammora-protocol/sdk ${SDK_VERSION} (exact pin)`} />
          <KV k="Chain" v={`GIWA Sepolia · ${CHAIN_ID} · testnet only — assets have no real value`} />
          <KV k="Docs" v="docs.ammora.org" link="https://docs.ammora.org/" />
          <KV k="Explorer" v={EXPLORER} link={EXPLORER} />
          <KV k="Source code" v="This project is open source — see the repository that hosts this page (README.md)." />
        </div>
        <h3>RantauPad proof launch — RANTAU (RTU)</h3>
        <p className="muted">Launched from this app by its creator through the Ammora V4 factory (Config #115). These links are permanent; they do not depend on this browser session.</p>
        <div className="grid">
          <KV k="Proof token" v={`${RANTAU.token} (${RANTAU.name} / ${RANTAU.symbol})`} link={explorerAddr(RANTAU.token)} />
          <KV k="Proof curve" v={RANTAU.curve} link={explorerAddr(RANTAU.curve)} />
          <KV k="Creator" v={RANTAU.creator} link={explorerAddr(RANTAU.creator)} />
          <KV k="Launch transaction" v={RANTAU.launchTx} link={explorerTx(RANTAU.launchTx)} />
          <KV k="Token metadata" v={RANTAU.metadataURI} link={RANTAU.metadataURI} />
          <KV k="Token image" v={RANTAU.imageURI} link={RANTAU.imageURI} />
        </div>
        <h3>RANTAU proof trades</h3>
        <p className="muted">The proof token was not only launched from this app — it was traded on its own curve through this app. Every transaction below is confirmed on GIWA Sepolia (status ok) and links to the explorer.</p>
        <div className="grid">
          <KV k="Launch (createLaunch)" v="0x8fcf90a8…f412f" link={explorerTx('0x8fcf90a8c39874ace54ba93c53f41dbf6e4bfeefdf8e02e9065ad5def09f412f')} />
          <KV k="Creator metadata set (token image)" v="0x3afb7815…a754d0" link={explorerTx('0x3afb7815a49ef7ac5b4642ba04ea6da7215ee169b0f0088c4e9ea905a8a754d0')} />
          <KV k="Buy — WETH approval" v="0x755c4de5…28ed71" link={explorerTx('0x755c4de5784794991852ada0ce071677f6e3a5eb96e3eb86226fa1e08628ed71')} />
          <KV k="Buy — 0.00001 WETH → 580,230.14 RTU" v="0xf45d244f…09fbd3c" link={explorerTx('0xf45d244f012e7bbc59b4f0f58b8d1d9abb738547a6d387f9802bd5c2909fbd3c')} />
          <KV k="Sell — 100 RTU (#1)" v="0x9398c5c5…6bd30" link={explorerTx('0x9398c5c59b1836e155f8cc8d8bd46210daff61a1bec45e481bebcca8bf96bd30')} />
          <KV k="Sell — 100 RTU (#2)" v="0xcee96f5b…0d79a" link={explorerTx('0xcee96f5b6ccf2bf0917f700a2cbf397543818e88c314ee8b6245db388d30d79a')} />
        </div>
        <h3>RantauPad NFT market — Rantau Sailors (SAIL)</h3>
        <p className="muted">The NFT market below runs on RantauPad&apos;s own factory contract: no owner, no privileged functions, anyone can list a collection with one transaction. Its genesis collection is <strong>Rantau Sailors (SAIL)</strong>, created by the same creator wallet as RANTAU, and token #1 is already minted. Permanent links:</p>
        <div className="grid">
          <KV k="NFT factory (RantauFactory)" v={NFT_FACTORY} link={explorerAddr(NFT_FACTORY)} />
          <KV k="Factory deploy transaction" v="0xcfcf1394…adf79" link={explorerTx(NFT_FACTORY_DEPLOY_TX)} />
          <KV k="Genesis collection — Rantau Sailors (SAIL)" v={GENESIS_COLLECTION} link={explorerAddr(GENESIS_COLLECTION)} />
          <KV k="Collection create transaction" v="0x56ec8ba5…1926d" link={explorerTx(GENESIS_CREATE_TX)} />
          <KV k="Mint #1 transaction" v="0x05dd56bf…133ed" link={explorerTx(GENESIS_MINT1_TX)} />
          <KV k="Collection metadata" v={GENESIS_METADATA_URI} link={GENESIS_METADATA_URI} />
        </div>
        <div className="reviewer-guide">
          <strong>Reviewer guide — verify RantauPad in 3 steps</strong>
          <ol>
            <li><strong>Check the live panel.</strong> The network section above reads the Ammora deployment from the SDK catalog and verifies the V4 core bindings on-chain — no screenshots, live chain state.</li>
            <li><strong>Open the proof launch.</strong> Follow the RANTAU launch transaction link above: a real <code>createLaunch</code> from this app, with its token and curve on the GIWA explorer.</li>
            <li><strong>Try a testnet trade.</strong> Connect a wallet on GIWA Sepolia (91342), pick any launch card, and buy a tiny amount on its curve — quotes, approvals, and the swap are all built by the app.</li>
          </ol>
        </div>
        <h3>Your recent transactions (this session)</h3>
        {txs.length === 0 && <p className="muted">Nothing sent yet. Transactions you confirm in your wallet will appear here with explorer links.</p>}
        {txs.map((t) => (
          <p key={t.hash} className="txline">{t.label}: <a href={explorerTx(t.hash)} target="_blank" rel="noreferrer">{t.hash}</a></p>
        ))}
      </section>

      <footer className="footer">
        <p>RantauPad is an independent testnet demo built for the Ammora Builder Mission. Not affiliated with Ammora or GIWA. Testnet assets have no value; nothing here is financial advice.</p>
        <p className="muted">“Rantau” is the Minangkabau tradition of venturing out to build something of your own — this pad is a small perantau launchpad from West Sumatra to the GIWA ecosystem.</p>
      </footer>
    </div>
  );
}

/** One friendly line for the user; the raw viem/RPC text is folded away. */
function ErrorFold({ message, raw }: { message: string; raw: string }) {
  return (
    <div>
      <p className="err">{message}</p>
      <details className="err-details">
        <summary>Technical details</summary>
        <pre>{raw}</pre>
      </details>
    </div>
  );
}

function KV({ k, v, link }: { k: string; v: string; link?: string }) {
  return (
    <div className="kv">
      <span className="k">{k}</span>
      {link ? <a className="v mono" href={link} target="_blank" rel="noreferrer">{v}</a> : <span className="v">{v}</span>}
    </div>
  );
}

/* ---------------- Launch cards: artwork, freshness, graduation ---------------- */

function TokenAvatar({ launch, size = 64, eager = false }: { launch: Launch; size?: number; eager?: boolean }) {
  const [broken, setBroken] = useState(false);
  const [lazyUrl, setLazyUrl] = useState<string | undefined>(undefined);
  const holderRef = useRef<HTMLSpanElement>(null);
  const imageUrl = launch.imageUrl ?? lazyUrl;
  useEffect(() => { setBroken(false); }, [imageUrl, launch.token]);
  // Priority artwork (pinned proof launch + top cards): resolve immediately
  // instead of waiting for the card to scroll into view.
  useEffect(() => {
    if (!eager || launch.imageUrl || lazyUrl) return;
    let cancelled = false;
    resolveLaunchImage(launch).then((u) => { if (!cancelled) setLazyUrl(u); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [eager, launch, launch.imageUrl, lazyUrl]);
  // Lazy artwork: the on-chain metadata lookup (an RPC read plus a fetch)
  // only runs when this card is about to be seen, not for the whole grid
  // up front — that burst is what tripped the public RPC rate limit in v2.
  useEffect(() => {
    if (eager || launch.imageUrl || lazyUrl) return;
    const el = holderRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      resolveLaunchImage(launch).then(setLazyUrl).catch(() => undefined);
      return;
    }
    let cancelled = false;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        resolveLaunchImage(launch).then((u) => { if (!cancelled) setLazyUrl(u); }).catch(() => undefined);
      }
    }, { rootMargin: '240px' });
    io.observe(el);
    return () => { cancelled = true; io.disconnect(); };
  }, [eager, launch, launch.imageUrl, lazyUrl]);
  const avatar = avatarFor(launch.token, launch.name, launch.symbol);
  return (
    <span ref={holderRef} className="token-art-holder" style={{ width: size, height: size }}>
      {imageUrl && !broken ? (
        <img
          className="token-art"
          src={imageUrl}
          alt={`${launch.name ?? launch.symbol ?? 'Token'} artwork`}
          width={size}
          height={size}
          loading="lazy"
          onError={() => setBroken(true)}
        />
      ) : (
        <span className="token-art generated" style={{ background: avatar.background, width: size, height: size }} aria-label="Generated token avatar">
          <span>{avatar.initials}</span>
        </span>
      )}
    </span>
  );
}

function timeAgo(timestamp?: bigint): string {
  if (!timestamp) return '';
  const seconds = Math.max(0, Math.floor(Date.now() / 1000) - Number(timestamp));
  if (seconds < 90) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

function LaunchCard({ launch, selected, onSelect, priority = false }: { launch: Launch; selected: boolean; onSelect: (curve: string) => void; priority?: boolean }) {
  const grad = launch.graduation;
  const fresh = launch.timestamp ? Math.floor(Date.now() / 1000) - Number(launch.timestamp) < 1800 : false;
  const pct = grad?.usesQuoteThreshold ? Math.min(100, Number(grad.progressBps) / 100) : grad?.state === 'Migrated' ? 100 : 0;
  const selectAndScroll = () => {
    onSelect(launch.curve);
    document.getElementById('curve-inspector')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <article
      className={`token-card ${selected ? 'sel' : ''}${launch.pinned ? ' pinned' : ''}`}
      onClick={() => onSelect(launch.curve)}
      onKeyDown={(e) => { if (e.key === 'Enter') onSelect(launch.curve); }}
      tabIndex={0}
      role="button"
      aria-label={`Inspect ${launch.name ?? launch.token}`}
    >
      {(launch.pinned || fresh) && (
        <div className="token-card-badges">
          {launch.pinned && <span className="proof-badge">Proof launch</span>}
          {fresh && <span className="fresh-badge">Fresh</span>}
        </div>
      )}
      <div className="token-card-head">
        <TokenAvatar launch={launch} eager={priority} />
        <div className="token-card-title">
          <strong className="token-name" title={launch.name ?? undefined}>{launch.name ?? 'Loading…'}</strong>
          <span className="token-subline">
            {launch.symbol ? <span className="gold-text token-symbol">{launch.symbol}</span> : null}
            <span className="muted mono token-addr">{shortAddr(launch.token)}</span>
          </span>
          <span className="muted token-metaline">
            <span className="token-metaline-main">Config #{launch.configId.toString()} · block {launch.blockNumber.toString()}</span>
            {launch.timestamp ? <span className="token-metaline-time">· {timeAgo(launch.timestamp)}</span> : null}
          </span>
        </div>
      </div>
      <div className="token-progress">
        <div className="row-between">
          <span className="muted">Graduation</span>
          {grad ? <span className={`badge ${grad.state}`}>{grad.state}</span> : <span className="muted">loading…</span>}
        </div>
        {grad?.usesQuoteThreshold ? (
          <>
            <div className="meter slim"><div className="fill" style={{ width: `${pct}%` }} /></div>
            <span className="muted">{fmtUnits(grad.current, 18)} / {fmtUnits(grad.target, 18)} WETH · {pct.toFixed(2)}%</span>
          </>
        ) : grad ? (
          <span className="muted">{grad.state === 'Migrated' ? 'Migrated to its graduated pool.' : 'Price-triggered graduation — no reserve target to chart.'}</span>
        ) : (
          <div className="meter slim"><div className="fill loading" style={{ width: '38%' }} /></div>
        )}
      </div>
      <div className="token-card-foot">
        <span className="muted mono">curve {shortAddr(launch.curve)} · by {shortAddr(launch.creator)}</span>
        <button className="btn gold sm" onClick={(e) => { e.stopPropagation(); selectAndScroll(); }}>Trade</button>
      </div>
    </article>
  );
}

/* ---------------- Curve panel: graduation meter + buy/sell ---------------- */

function CurvePanel({ curveAddr, onCurveChange, wallet, recordTx }: {
  curveAddr: string; onCurveChange: (a: string) => void; wallet: WalletState | null; recordTx: (l: string, h: Hex) => void;
}) {
  const [state, setState] = useState<CurveState | null>(null);
  const [meta, setMeta] = useState<{ name: string; symbol: string; decimals: number } | null>(null);
  const [err, setErr] = useState('');
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [amount, setAmount] = useState('0.001');
  const [slippageBps, setSlippageBps] = useState('100');
  const [quote, setQuote] = useState<{ amountOut: bigint; fee: bigint; minOut: bigint } | null>(null);
  const [busy, setBusy] = useState('');

  const load = useCallback(async (addr: string) => {
    setErr(''); setState(null); setQuote(null); setMeta(null);
    if (!isAddress(addr)) { if (addr) setErr('That is not a valid curve address.'); return; }
    try {
      const s = await loadCurveState(addr as Address);
      setState(s);
      loadTokenMeta(s.baseToken).then(setMeta).catch(() => undefined);
    } catch (e) { setErr(e instanceof Error ? e.message.slice(0, 240) : String(e)); }
  }, []);

  useEffect(() => { if (curveAddr) load(curveAddr); }, [curveAddr, load]);

  const grad = state ? graduationOf(state) : null;
  const inDecimals = state ? (side === 'buy' ? 18 : meta?.decimals ?? 18) : 18;
  const outDecimals = state ? (side === 'buy' ? meta?.decimals ?? 18 : 18) : 18;

  const doQuote = async () => {
    if (!state) return;
    setErr(''); setBusy('quote');
    try {
      const amountIn = parseUnits(amount || '0', inDecimals);
      if (amountIn <= 0n) throw new Error('Enter an amount above zero.');
      const q = await quoteCurve(state.curve, amountIn, side === 'sell');
      const slip = BigInt(slippageBps || '0');
      if (slip < 0n || slip >= 10000n) throw new Error('Slippage must be between 0 and 9999 bps.');
      const minOut = (q.amountOut * (10000n - slip)) / 10000n;
      setQuote({ amountOut: q.amountOut, fee: q.fee, minOut });
    } catch (e) { setErr(e instanceof Error ? e.message.slice(0, 240) : String(e)); }
    setBusy('');
  };

  const doTrade = async () => {
    if (!state || !wallet || !quote) return;
    setErr(''); setBusy('trade');
    try {
      const amountIn = parseUnits(amount || '0', inDecimals);
      const tokenIn = side === 'buy' ? state.quoteToken : state.baseToken;
      const allowance = await readAllowance(tokenIn, wallet.address, state.curve);
      if (allowance < amountIn) {
        setBusy('approval');
        const data = encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [state.curve, amountIn] });
        const h = await sendWalletTx({ to: tokenIn, data }, wallet.address);
        recordTx(`Approve ${side === 'buy' ? 'WETH' : meta?.symbol ?? 'token'} for curve`, h);
        await waitReceipt(h);
      }
      setBusy('swap');
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
      const data = encodeFunctionData({
        abi: ammoraLaunchPoolV4Abi, functionName: 'swapExactInput',
        args: [amountIn, quote.minOut, side === 'sell', false, wallet.address, deadline],
      });
      const h = await sendWalletTx({ to: state.curve, data }, wallet.address);
      recordTx(side === 'buy' ? 'Buy on curve' : 'Sell on curve', h);
      await waitReceipt(h);
      load(state.curve);
    } catch (e) { setErr(e instanceof Error ? e.message.slice(0, 240) : String(e)); }
    setBusy('');
  };

  return (
    <section className="card" id="curve-inspector">
      <h2>Curve inspector — graduation meter &amp; trade</h2>
      <div className="row">
        <input className="input grow mono" placeholder="Curve (launch pool) address — or select a launch above" value={curveAddr} onChange={(e) => onCurveChange(e.target.value.trim())} />
        <button className="btn ghost" onClick={() => load(curveAddr)}>Load</button>
      </div>
      {err && <p className="err">{err}</p>}
      {state && grad && (
        <>
          <div className="grid">
            <KV k="Token" v={meta ? `${meta.name} (${meta.symbol})` : state.baseToken} link={explorerAddr(state.baseToken)} />
            <KV k="Quote asset" v={`${state.quoteToken}${state.quoteToken.toLowerCase() === WETH.toLowerCase() ? ' (WETH)' : ''}`} link={explorerAddr(state.quoteToken)} />
            <KV k="Config" v={`#${state.configId.toString()} · curve status code ${state.status} · fee ${state.currentFeeBps} bps`} />
            <KV k="Creator" v={state.creator} link={explorerAddr(state.creator)} />
          </div>
          <div className="meter-wrap">
            <div className="row-between">
              <strong>Graduation readiness</strong>
              <span className={`badge ${grad.state}`}>{grad.state}</span>
            </div>
            {grad.usesQuoteThreshold ? (
              <>
                <div className="meter"><div className="fill" style={{ width: `${Math.min(100, Number(grad.progressBps) / 100)}%` }} /></div>
                <p className="muted">Net quote reserve {fmtUnits(grad.current, 18)} WETH of {fmtUnits(grad.target, 18)} WETH threshold ({(Number(grad.progressBps) / 100).toFixed(2)}%). ReadyToMigrate and Migrated are separate states: reaching the target only makes a curve ready — only a completed migration creates the graduated pool{state.canonicalPool !== ZERO ? ` (${shortAddr(state.canonicalPool)})` : ''}.</p>
              </>
            ) : (
              <p className="muted">This curve does not use a quote-reserve threshold (migrationQuoteThreshold = 0); its graduation trigger is price-based, so no reserve meter can be shown honestly. Migrated state is read from its canonical pool: {state.canonicalPool === ZERO ? 'not migrated yet' : state.canonicalPool}.</p>
            )}
          </div>
          <div className="trade">
            <div className="row">
              <div className="seg">
                <button className={side === 'buy' ? 'on' : ''} onClick={() => { setSide('buy'); setQuote(null); }}>Buy</button>
                <button className={side === 'sell' ? 'on' : ''} onClick={() => { setSide('sell'); setQuote(null); }}>Sell</button>
              </div>
              <input className="input" style={{ width: 140 }} value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount in" />
              <span className="muted">{side === 'buy' ? 'WETH in' : `${meta?.symbol ?? 'token'} in`}</span>
              <input className="input" style={{ width: 90 }} value={slippageBps} onChange={(e) => setSlippageBps(e.target.value)} aria-label="Slippage bps" />
              <span className="muted">slippage bps</span>
              <button className="btn ghost" onClick={doQuote} disabled={busy !== ''}>{busy === 'quote' ? 'Quoting…' : 'Get quote'}</button>
            </div>
            {quote && (
              <div className="plan">
                <p>Estimated out: <strong>{fmtUnits(quote.amountOut, outDecimals)} {side === 'buy' ? meta?.symbol ?? 'tokens' : 'WETH'}</strong> · fee {fmtUnits(quote.fee, inDecimals)} · minimum out after slippage: {fmtUnits(quote.minOut, outDecimals)}</p>
                <p className="muted">Trades settle in WETH against the curve. An approval for exactly the input amount is sent first if your allowance is short — never an unlimited approval.</p>
                <button className="btn gold" onClick={doTrade} disabled={!wallet || busy !== ''}>
                  {!wallet ? 'Connect wallet to trade' : busy === 'approval' ? 'Confirm approval in wallet…' : busy === 'swap' ? 'Confirm swap in wallet…' : `Confirm ${side} in wallet`}
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}

/* ---------------- Create token ---------------- */

function CreateToken({ wallet, recordTx }: { wallet: WalletState | null; recordTx: (l: string, h: Hex) => void }) {
  const [configIdStr, setConfigIdStr] = useState('115');
  const [cfg, setCfg] = useState<LaunchConfig | null>(null);
  const [cfgErr, setCfgErr] = useState('');
  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [metadataMode, setMetadataMode] = useState<'data' | 'manual'>('data');
  const [metadataURI, setMetadataURI] = useState('');
  const [wethAck, setWethAck] = useState(false);
  const [plan, setPlan] = useState<{ token: Address; curve: Address; value: bigint } | null>(null);
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState('');

  const loadCfg = async () => {
    setCfgErr(''); setCfg(null); setPlan(null);
    try {
      const id = BigInt(configIdStr || '0');
      setCfg(await loadConfig(id));
    } catch (e) { setCfgErr(e instanceof Error ? e.message.slice(0, 220) : String(e)); }
  };

  const dataMetadataURI = imageUrl.trim()
    ? buildDataMetadataUri({ name: name.trim(), symbol: symbol.trim().toUpperCase(), description: description.trim(), image: imageUrl.trim() })
    : '';
  const effectiveMetadataURI = metadataMode === 'data' ? dataMetadataURI : metadataURI.trim();

  const blocked = cfg?.blocked ?? false;
  const checks: { ok: boolean; label: string; editable?: boolean }[] = [
    { ok: !!cfg && !blocked, label: blocked ? `Config matches the blocked Config #6 identity (hash ${shortAddr(BLOCKED_CONFIG.configHash)}) — HARD BLOCKED by the docs graduation notice` : 'Config is not the blocked Config #6' },
    { ok: !!cfg?.enabled, label: cfg ? (cfg.enabled ? 'Config is enabled on-chain' : 'Config is DISABLED on-chain') : 'Config enabled (load a Config first)' },
    { ok: !!cfg && cfg.quoteToken.toLowerCase() === WETH.toLowerCase(), label: 'Quote asset is WETH (0x4200…0006) — creation and trading settle in WETH' },
    { ok: wethAck, label: 'I understand: native ETH only pays gas + the pool creation fee; it is not the settlement asset', editable: true },
    { ok: name.trim().length > 0 && symbol.trim().length > 0, label: 'Token name and symbol are filled in' },
    ...(imageUrl.trim() ? [{ ok: looksLikeUri(imageUrl), label: 'Token image URL looks usable (https://, ipfs://, or data:)' }] : []),
    ...(metadataMode === 'manual' && metadataURI.trim() ? [{ ok: looksLikeUri(metadataURI), label: 'Manual metadata URI looks usable (https://, ipfs://, or data:)' }] : []),
    { ok: !!wallet && wallet.chainId === CHAIN_ID, label: wallet ? (wallet.chainId === CHAIN_ID ? 'Wallet is on GIWA Sepolia (91342)' : `Wallet is on chain ${wallet.chainId} — switch to 91342`) : 'Wallet connected on GIWA Sepolia (91342)' },
  ];
  const allOk = checks.every((c) => c.ok);

  const buildPlan = async () => {
    if (!cfg || !wallet) return;
    setBusy('plan'); setCfgErr('');
    try {
      const pred = await predictLaunch(wallet.address, cfg.configId, effectiveMetadataURI);
      setPlan({ token: pred.token, curve: pred.curve, value: cfg.poolCreationFee });
    } catch (e) { setCfgErr(e instanceof Error ? e.message.slice(0, 220) : String(e)); }
    setBusy('');
  };

  const confirmCreate = async () => {
    if (!cfg || !wallet || !plan) return;
    setBusy('send'); setCfgErr('');
    try {
      const data = encodeFunctionData({
        abi: ammoraLaunchFactoryV4Abi, functionName: 'createLaunch',
        args: [name.trim(), symbol.trim().toUpperCase(), effectiveMetadataURI, cfg.configId],
      });
      const h = await sendWalletTx({ to: FACTORY, data, value: plan.value }, wallet.address);
      recordTx(`Create token ${symbol.toUpperCase()}`, h);
      const r = await waitReceipt(h);
      setDone(r.status === 'success' ? `Launch confirmed in block ${r.blockNumber.toString()}. Predicted token ${plan.token}, curve ${plan.curve} — verify on the explorer link in the Proof section.` : 'Transaction reverted.');
    } catch (e) { setCfgErr(e instanceof Error ? e.message.slice(0, 220) : String(e)); }
    setBusy('');
  };

  const creatorPct = cfg ? cfg.creatorShareOfNonProtocolBps / 100 : 0;
  const partnerPct = cfg ? (10000 - cfg.creatorShareOfNonProtocolBps) / 100 : 0;

  return (
    <section className="card" id="create-token">
      <h2>Create token</h2>
      <p className="muted">Launches a new token + ALC curve on the Ammora V4 factory using an existing registry Config. The plan is built from live chain state and the SDK&apos;s predicted-launch helper; only your wallet can sign and send it.</p>
      <div className="row">
        <label className="lbl">Config ID <input className="input" style={{ width: 100 }} value={configIdStr} onChange={(e) => setConfigIdStr(e.target.value.replace(/[^0-9]/g, ''))} /></label>
        <button className="btn ghost" onClick={loadCfg}>Load Config</button>
        <label className="lbl grow">Token name <input className="input grow" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Rantau Token" /></label>
        <label className="lbl">Symbol <input className="input" style={{ width: 100 }} value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="RTU" /></label>
      </div>
      <div className="row">
        <label className="lbl grow">Token image URL (optional)
          <input className="input grow mono" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…/logo.png or ipfs://…" />
        </label>
        <label className="lbl grow">Description (optional)
          <input className="input grow" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="One line about this token" />
        </label>
        {imageUrl.trim() && (
          <div className="image-preview">
            <img src={normalizeUri(imageUrl)} alt="Token artwork preview" width={56} height={56} />
            <span className="muted">Live preview</span>
          </div>
        )}
      </div>
      <div className="metadata-box">
        <div className="row-between">
          <strong>Token metadata</strong>
          <div className="seg">
            <button className={metadataMode === 'data' ? 'on' : ''} onClick={() => setMetadataMode('data')}>Data URI</button>
            <button className={metadataMode === 'manual' ? 'on' : ''} onClick={() => setMetadataMode('manual')}>Manual URI</button>
          </div>
        </div>
        {metadataMode === 'data' ? (
          <>
            <p className="muted">Data-URI mode: RantauPad builds <code>{'{ name, symbol, description, image }'}</code> JSON from the fields above and base64-encodes it into a <code>data:application/json</code> URI used as the launch metadata URI. It works instantly with no hosting or IPFS account. Honest detail: the JSON travels inside the URI; the image file itself still lives at the image URL you provide.</p>
            {dataMetadataURI
              ? <p className="mono uri-preview">{dataMetadataURI.slice(0, 96)}… ({dataMetadataURI.length} chars)</p>
              : <p className="muted">Add a token image URL above to generate the data URI. Without an image, the launch simply carries no metadata URI.</p>}
          </>
        ) : (
          <>
            <p className="muted">Manual mode: paste a metadata URI you already host (IPFS, HTTPS, or data:) — it is used exactly as given.</p>
            <label className="lbl grow">Metadata URI (optional) <input className="input grow mono" value={metadataURI} onChange={(e) => setMetadataURI(e.target.value)} placeholder="ipfs://… or https://…" /></label>
          </>
        )}
      </div>
      {cfgErr && <p className="err">{cfgErr}</p>}
      {cfg && (
        <>
          <div className="grid">
            <KV k="Config" v={`#${cfg.configId.toString()} · hash ${shortAddr(cfg.configHash)} · ${cfg.enabled ? 'enabled' : 'DISABLED'}${cfg.blocked ? ' · BLOCKED' : ''}`} />
            <KV k="Quote token" v={cfg.quoteToken} link={explorerAddr(cfg.quoteToken)} />
            <KV k="Partner recipient" v={cfg.partnerRecipient} link={explorerAddr(cfg.partnerRecipient)} />
            <KV k="Pool creation fee" v={`${fmtUnits(cfg.poolCreationFee, 18)} ETH (native, paid with the launch transaction)`} />
            <KV k="Total supply" v={`${fmtUnits(cfg.totalSupply, cfg.tokenDecimals)} tokens · ${cfg.tokenDecimals} decimals`} />
            <KV k="Graduation threshold" v={`${fmtUnits(cfg.migrationQuoteThreshold, 18)} WETH net quote reserve · mode ${cfg.migrationMode === 1 ? 'Compounding' : 'Concentrated'}`} />
          </div>
          <div className="fee-preview">
            <strong>Fee split preview — non-protocol fee share</strong>
            <div className="splitbar">
              <div className="seg-creator" style={{ width: `${creatorPct}%` }} />
              <div className="seg-partner" style={{ width: `${partnerPct}%` }} />
            </div>
            <p className="muted">Creator {creatorPct.toFixed(2)}% · Partner {partnerPct.toFixed(2)}% — read from the Config&apos;s <code>creatorShareOfNonProtocolBps</code> ({cfg.creatorShareOfNonProtocolBps} bps). The protocol&apos;s own share is set by the fee policy and is not part of this split.</p>
          </div>
        </>
      )}
      <div className="checklist">
        <strong>Safety launch checklist</strong>
        {checks.map((c) => (
          <label key={c.label} className={`check ${c.ok ? 'ok' : ''}`}>
            <input
              type="checkbox"
              checked={c.ok}
              readOnly={!c.editable}
              onChange={c.editable ? (e) => setWethAck(e.target.checked) : undefined}
            />
            <span>{c.label}</span>
          </label>
        ))}
        <p className="muted">The launch plan button stays disabled until every item is green.</p>
      </div>
      <div className="row">
        <button className="btn ghost" onClick={buildPlan} disabled={!allOk || busy !== ''}>{busy === 'plan' ? 'Building plan…' : 'Build launch plan'}</button>
        {plan && (
          <div className="plan grow">
            <p>Plan review — predicted token <a href={explorerAddr(plan.token)} target="_blank" rel="noreferrer">{plan.token}</a>, predicted curve <a href={explorerAddr(plan.curve)} target="_blank" rel="noreferrer">{plan.curve}</a>, value {fmtUnits(plan.value, 18)} ETH (pool creation fee). Metadata: {effectiveMetadataURI ? `${metadataMode === 'data' ? 'data URI built from your image fields' : 'manual URI'} (${effectiveMetadataURI.length} chars)` : 'none'}. Prediction is nonce-sensitive; the confirmed <code>LaunchCreated</code> receipt is the final identity.</p>
            <button className="btn gold" onClick={confirmCreate} disabled={busy !== ''}>{busy === 'send' ? 'Confirm in wallet…' : 'Confirm launch in wallet'}</button>
          </div>
        )}
      </div>
      {done && <p className="ok-text">{done}</p>}
    </section>
  );
}

/* ---------------- Creator tools: setCreatorMetadataURI ---------------- */

interface ResolvedLaunch {
  token: Address;
  curve: Address;
  creator: Address;
  currentUri: string;
}

function CreatorTools({ wallet, recordTx }: { wallet: WalletState | null; recordTx: (l: string, h: Hex) => void }) {
  const [input, setInput] = useState('');
  const [newUri, setNewUri] = useState('');
  const [resolved, setResolved] = useState<ResolvedLaunch | null>(null);
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState('');

  const isRantauCreator = !!wallet && wallet.address.toLowerCase() === RANTAU.creator.toLowerCase();
  const wrongChain = !!wallet && wallet.chainId !== CHAIN_ID;

  const explainFailure = (e: unknown): string => {
    const msg = e instanceof Error ? e.message.slice(0, 260) : String(e).slice(0, 260);
    return `${msg} — Note: setCreatorMetadataURI only succeeds when the connected wallet is the token's creator; for anyone else the factory reverts the transaction.`;
  };

  const loadPair = async (value: string): Promise<ResolvedLaunch> => {
    const trimmed = value.trim();
    if (!isAddress(trimmed)) throw new Error('Enter a valid token (or curve) address.');
    const pair = await resolveTokenCurvePair(trimmed as Address);
    const [state, currentUri] = await Promise.all([
      loadCurveState(pair.curve),
      loadCreatorMetadataURI(pair.curve).catch(() => ''),
    ]);
    const info: ResolvedLaunch = { token: pair.token, curve: pair.curve, creator: state.creator, currentUri };
    setResolved(info);
    return info;
  };

  const doLoad = async () => {
    setErr(''); setDone(''); setBusy('load');
    try { await loadPair(input); }
    catch (e) { setResolved(null); setErr(e instanceof Error ? e.message.slice(0, 260) : String(e)); }
    setBusy('');
  };

  const sendSetMetadata = async (curve: Address, uri: string, label: string) => {
    if (!wallet) throw new Error('Connect your wallet first.');
    if (wallet.chainId !== CHAIN_ID) throw new Error(`Wallet is on chain ${wallet.chainId} — switch to GIWA Sepolia (91342) first.`);
    if (!uri.trim()) throw new Error('Enter the new metadata URI first.');
    const data = encodeFunctionData({
      abi: ammoraLaunchFactoryV4Abi, functionName: 'setCreatorMetadataURI',
      args: [curve, uri.trim()],
    });
    const h = await sendWalletTx({ to: FACTORY, data }, wallet.address);
    recordTx(label, h);
    const receipt = await waitReceipt(h);
    if (receipt.status !== 'success') throw new Error(`Transaction ${h} reverted on-chain.`);
    return h;
  };

  const doSet = async () => {
    setErr(''); setDone(''); setBusy('set');
    try {
      const info = resolved ?? (await loadPair(input));
      await sendSetMetadata(info.curve, newUri, 'Set creator metadata');
      setDone(`Creator metadata updated for token ${info.token}. Reloading the launch cards will pick up the new artwork.`);
      setResolved({ ...info, currentUri: newUri.trim() });
    } catch (e) { setErr(explainFailure(e)); }
    setBusy('');
  };

  const doSetRantau = async () => {
    setErr(''); setDone(''); setBusy('rantau');
    try {
      await sendSetMetadata(RANTAU.curve, RANTAU.metadataURI, 'Set RANTAU creator metadata');
      setInput(RANTAU.token);
      setNewUri(RANTAU.metadataURI);
      setResolved({ token: RANTAU.token, curve: RANTAU.curve, creator: RANTAU.creator, currentUri: RANTAU.metadataURI });
      setDone('RANTAU creator metadata is set on-chain. Its card artwork now resolves from the on-chain pointer as well as this site.');
    } catch (e) { setErr(explainFailure(e)); }
    setBusy('');
  };

  return (
    <section className="card" id="creator-tools">
      <h2>Creator tools — token image &amp; metadata</h2>
      <p className="muted">Already launched a token without artwork? Point its creator metadata at a hosted JSON (with an <code>image</code> field) and every RantauPad card will pick the artwork up. On-chain this calls the V4 factory&apos;s <code>setCreatorMetadataURI(curve, uri)</code> — the factory resolves your token to its curve for you here. Only the token&apos;s creator can set it; anyone else&apos;s transaction reverts.</p>

      {isRantauCreator && (
        <div className="creator-special">
          <img src={`${import.meta.env.BASE_URL}${RANTAU.imagePath}`} alt="RANTAU token logo" width={72} height={72} />
          <div className="grow">
            <strong>Your proof token: {RANTAU.name} ({RANTAU.symbol})</strong>
            <p className="muted">You are connected as RANTAU&apos;s creator. One click sets its creator metadata to the metadata hosted by this site — logo included:</p>
            <p className="mono uri-preview">{RANTAU.metadataURI}</p>
          </div>
          <button className="btn gold" onClick={doSetRantau} disabled={busy !== '' || wrongChain}>
            {busy === 'rantau' ? 'Confirm in wallet…' : 'Set RANTAU image metadata'}
          </button>
        </div>
      )}

      <div className="row">
        <label className="lbl grow">Token address (curve address also works)
          <input className="input grow mono" value={input} onChange={(e) => setInput(e.target.value)} placeholder="0x… token address" />
        </label>
        <button className="btn ghost" onClick={doLoad} disabled={busy !== ''}>{busy === 'load' ? 'Loading…' : 'Load token'}</button>
      </div>
      <div className="row">
        <label className="lbl grow">New metadata URI
          <input className="input grow mono" value={newUri} onChange={(e) => setNewUri(e.target.value)} placeholder="https://…/metadata.json or ipfs://…" />
        </label>
      </div>
      {resolved && (
        <div className="grid">
          <KV k="Token" v={resolved.token} link={explorerAddr(resolved.token)} />
          <KV k="Curve" v={resolved.curve} link={explorerAddr(resolved.curve)} />
          <KV k="Creator" v={resolved.creator} link={explorerAddr(resolved.creator)} />
          <KV k="Current creator metadata URI" v={resolved.currentUri || '(empty — no artwork pointer set yet)'} link={resolved.currentUri ? normalizeUri(resolved.currentUri) : undefined} />
        </div>
      )}
      {wallet && resolved && wallet.address.toLowerCase() !== resolved.creator.toLowerCase() && (
        <p className="err">Connected wallet {shortAddr(wallet.address)} is not this token&apos;s creator ({shortAddr(resolved.creator)}). Setting metadata would revert.</p>
      )}
      {wrongChain && <p className="err">Wallet is on chain {wallet.chainId} — switch to GIWA Sepolia (91342) to set metadata.</p>}
      {err && <p className="err">{err}</p>}
      {done && <p className="ok-text">{done}</p>}
      <div className="row">
        <button className="btn gold" onClick={doSet} disabled={!wallet || busy !== '' || wrongChain}>
          {!wallet ? 'Connect wallet to set metadata' : busy === 'set' ? 'Confirm in wallet…' : 'Set creator metadata'}
        </button>
      </div>
    </section>
  );
}

/* ---------------- NFT market: RantauFactory collections ---------------- */

interface CollectionCardData {
  info: NftCollection;
  meta?: TokenMetadataJson;
}

function NftMarket({ wallet, recordTx }: { wallet: WalletState | null; recordTx: (l: string, h: Hex) => void }) {
  const [cards, setCards] = useState<CollectionCardData[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const addresses = await loadCollectionAddresses();
      // The genesis collection always leads the grid; the rest newest-first.
      const genesis = addresses.filter((a) => a.toLowerCase() === GENESIS_COLLECTION.toLowerCase());
      const rest = addresses.filter((a) => a.toLowerCase() !== GENESIS_COLLECTION.toLowerCase()).reverse();
      setCards([]);
      // One collection at a time: every read is paced by the RPC queue, and
      // the grid fills in progressively instead of waiting on the slowest.
      for (const address of [...genesis, ...rest]) {
        try {
          const info = await loadCollection(address);
          setCards((prev) => [...prev.filter((c) => c.info.address !== info.address), { info }]);
          fetchMetadataJson(info.metadataURI)
            .then((meta) => {
              if (meta) setCards((prev) => prev.map((c) => (c.info.address === info.address ? { ...c, meta } : c)));
            })
            .catch(() => undefined);
        } catch { /* keep loading the rest of the grid */ }
      }
      setLoaded(true);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setLoading(false);
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  const patchMinted = useCallback((address: Address, totalMinted: bigint) => {
    setCards((prev) => prev.map((c) => (c.info.address === address ? { ...c, info: { ...c.info, totalMinted } } : c)));
  }, []);

  return (
    <section className="card" id="nft-market">
      <div className="row-between">
        <h2>NFT Market</h2>
        <button className="btn ghost" onClick={loadAll} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button>
      </div>
      <p className="muted">A small, friendly parody of the big NFT marketplaces — except every collection here lives on GIWA Sepolia testnet, and anyone can list their own with a single wallet signature (form below). Collections are read live from the <a href={explorerAddr(NFT_FACTORY)} target="_blank" rel="noreferrer">RantauFactory</a>: the factory has no owner and no privileged functions, so listings are automatic. Testnet only — these NFTs have no real value.</p>
      {err && (
        <ErrorFold
          message="Could not load the NFT collections — the public RPC is busy right now. The rest of the page still works; retry in a moment."
          raw={err}
        />
      )}
      {cards.length > 0 && (
        <div className="nft-grid">
          {cards.map((c) => (
            <NftCard key={c.info.address} data={c} wallet={wallet} recordTx={recordTx} onMinted={patchMinted} />
          ))}
        </div>
      )}
      {loading && cards.length === 0 && <div className="empty-state">Reading collections from the factory…</div>}
      {!loading && loaded && cards.length === 0 && !err && (
        <div className="empty-state">No collections listed yet. Be the first to submit one below.</div>
      )}
      <SubmitCollection wallet={wallet} recordTx={recordTx} onLaunched={loadAll} />
    </section>
  );
}

function NftCard({ data, wallet, recordTx, onMinted }: {
  data: CollectionCardData; wallet: WalletState | null; recordTx: (l: string, h: Hex) => void;
  onMinted: (address: Address, totalMinted: bigint) => void;
}) {
  const { info, meta } = data;
  const [imgBroken, setImgBroken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cardErr, setCardErr] = useState('');
  const [justMinted, setJustMinted] = useState('');
  const soldOut = info.totalMinted >= info.maxSupply;
  const pct = info.maxSupply > 0n ? Math.min(100, Number((info.totalMinted * 10000n) / info.maxSupply) / 100) : 0;
  const avatar = avatarFor(info.address, info.name, info.symbol);
  const image = meta?.image && !imgBroken ? meta.image : undefined;
  const displayName = meta?.name || info.name;

  const doMint = async () => {
    if (!wallet) return;
    setCardErr(''); setJustMinted(''); setBusy(true);
    try {
      if (wallet.chainId !== CHAIN_ID) throw new Error(`Wallet is on chain ${wallet.chainId} — switch to GIWA Sepolia (91342) first.`);
      const calldata = encodeFunctionData({ abi: nftCollectionAbi, functionName: 'mint' });
      const h = await sendWalletTx({ to: info.address, data: calldata, value: info.mintPrice }, wallet.address);
      recordTx(`Mint ${info.symbol} NFT`, h);
      const receipt = await waitReceipt(h);
      if (receipt.status !== 'success') throw new Error('Mint transaction reverted on-chain.');
      const total = await loadTotalMinted(info.address).catch(() => info.totalMinted + 1n);
      onMinted(info.address, total);
      setJustMinted('Minted! The newest token of this collection is in your wallet.');
    } catch (e) { setCardErr(e instanceof Error ? e.message.slice(0, 220) : String(e)); }
    setBusy(false);
  };

  return (
    <article className={`nft-card${info.genesis ? ' genesis' : ''}`}>
      {image ? (
        <img className="nft-art" src={image} alt={`${displayName} artwork`} loading="lazy" onError={() => setImgBroken(true)} />
      ) : (
        <span className="nft-art generated" style={{ background: avatar.background }} aria-label="Generated collection artwork">
          <span>{avatar.initials}</span>
        </span>
      )}
      <div className="nft-card-body">
        {info.genesis && <div className="token-card-badges"><span className="proof-badge">Genesis</span></div>}
        <strong className="token-name" title={displayName}>{displayName}</strong>
        <span className="token-subline">
          <span className="gold-text token-symbol">{info.symbol}</span>
          <span className="muted mono token-addr">{shortAddr(info.address)}</span>
        </span>
        {meta?.description && <p className="muted nft-desc">{meta.description}</p>}
        <span className="muted">by <a href={explorerAddr(info.creator)} target="_blank" rel="noreferrer">{shortAddr(info.creator)}</a> · <a href={explorerAddr(info.address)} target="_blank" rel="noreferrer">contract</a></span>
        <div className="token-progress">
          <div className="row-between">
            <span className="muted">Minted</span>
            <span className="muted">{info.totalMinted.toString()} / {info.maxSupply.toString()}</span>
          </div>
          <div className="meter slim"><div className="fill" style={{ width: `${pct}%` }} /></div>
          <div className="row-between">
            <span className="muted">Mint price</span>
            <strong>{info.mintPrice === 0n ? 'Free' : `${fmtUnits(info.mintPrice, 18)} ETH`}</strong>
          </div>
        </div>
        {cardErr && <p className="err">{cardErr}</p>}
        {justMinted && <p className="ok-text">{justMinted}</p>}
        <button className="btn gold" onClick={doMint} disabled={!wallet || soldOut || busy}>
          {!wallet ? 'Connect wallet to mint' : soldOut ? 'Sold out' : busy ? 'Confirm mint in wallet…' : `Mint 1 ${info.symbol}`}
        </button>
      </div>
    </article>
  );
}

/* ---------------- Submit a collection: one wallet signature ---------------- */

function SubmitCollection({ wallet, recordTx, onLaunched }: {
  wallet: WalletState | null; recordTx: (l: string, h: Hex) => void; onLaunched: () => void;
}) {
  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [description, setDescription] = useState('');
  const [maxSupply, setMaxSupply] = useState('100');
  const [priceEth, setPriceEth] = useState('0');
  const [metadataUrl, setMetadataUrl] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  const doLaunch = async () => {
    setErr(''); setDone('');
    if (!wallet) { setErr('Connect your wallet first.'); return; }
    if (wallet.chainId !== CHAIN_ID) { setErr(`Wallet is on chain ${wallet.chainId} — switch to GIWA Sepolia (91342) first.`); return; }
    const cleanName = name.trim();
    const cleanSymbol = symbol.trim().toUpperCase();
    if (!cleanName || !cleanSymbol) { setErr('Give your collection a name and a symbol.'); return; }
    let supply: bigint;
    try {
      supply = BigInt(maxSupply.trim());
      if (supply <= 0n) throw new Error('supply must be positive');
    } catch { setErr('Max supply must be a positive whole number.'); return; }
    let price: bigint;
    try {
      price = parseEther(priceEth.trim() || '0');
      if (price < 0n) throw new Error('price must not be negative');
    } catch { setErr('Mint price must be a valid ETH amount (0 for a free mint).'); return; }
    const metadataURI = metadataUrl.trim()
      ? metadataUrl.trim()
      : buildDataMetadataUri({ name: cleanName, symbol: cleanSymbol, description: description.trim(), image: imageUrl.trim() });
    setBusy(true);
    try {
      const calldata = encodeFunctionData({
        abi: nftFactoryAbi, functionName: 'createCollection',
        args: [cleanName, cleanSymbol, metadataURI, supply, price],
      });
      const h = await sendWalletTx({ to: NFT_FACTORY, data: calldata }, wallet.address);
      recordTx(`Launch NFT collection ${cleanSymbol}`, h);
      const receipt = await waitReceipt(h);
      if (receipt.status !== 'success') throw new Error('Collection launch transaction reverted on-chain.');
      setDone(`Collection launched in block ${receipt.blockNumber.toString()} — it is already listed in the grid above.`);
      onLaunched();
    } catch (e) { setErr(e instanceof Error ? e.message.slice(0, 240) : String(e)); }
    setBusy(false);
  };

  return (
    <div className="metadata-box nft-form">
      <div className="row-between">
        <strong>Submit your collection</strong>
        <span className="fresh-badge">1 signature</span>
      </div>
      <p className="muted">Fill this in, sign once, and the factory deploys your collection and lists it in the grid above automatically. Honest terms: this is testnet, and RantauPad does not review, rank, or curate submissions — anything anyone lists appears here, so always check a collection&apos;s creator address before minting. Unless you paste your own hosted metadata URL, the collection metadata JSON (<code>{'{ name, description, image }'}</code>) is built in your browser and carried as a data URI; the image itself stays at the image URL you provide.</p>
      <div className="row">
        <label className="lbl grow">Collection name <input className="input grow" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Rantau Sailors" /></label>
        <label className="lbl">Symbol <input className="input" style={{ width: 100 }} value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="SAIL" /></label>
        <label className="lbl">Max supply <input className="input" style={{ width: 110 }} value={maxSupply} onChange={(e) => setMaxSupply(e.target.value.replace(/[^0-9]/g, ''))} /></label>
        <label className="lbl">Mint price (ETH) <input className="input" style={{ width: 110 }} value={priceEth} onChange={(e) => setPriceEth(e.target.value)} placeholder="0" /></label>
      </div>
      <div className="row">
        <label className="lbl grow">Image URL <input className="input grow mono" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…/artwork.png or ipfs://…" /></label>
        <label className="lbl grow">Description <input className="input grow" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="One line about this collection" /></label>
      </div>
      <div className="row">
        <label className="lbl grow">Metadata URL (optional — overrides the fields above) <input className="input grow mono" value={metadataUrl} onChange={(e) => setMetadataUrl(e.target.value)} placeholder="https://…/collection.json or ipfs://…" /></label>
        {imageUrl.trim() && looksLikeUri(imageUrl) && (
          <div className="image-preview">
            <img src={normalizeUri(imageUrl)} alt="Collection artwork preview" width={56} height={56} />
            <span className="muted">Live preview</span>
          </div>
        )}
      </div>
      {err && <p className="err">{err}</p>}
      {done && <p className="ok-text">{done}</p>}
      <div className="row">
        <button className="btn gold" onClick={doLaunch} disabled={!wallet || busy}>
          {!wallet ? 'Connect wallet to launch a collection' : busy ? 'Confirm in wallet…' : 'Launch collection'}
        </button>
      </div>
    </div>
  );
}

/* ---------------- Wrap ETH <-> WETH ---------------- */

function WrapEth({ wallet, recordTx }: { wallet: WalletState | null; recordTx: (l: string, h: Hex) => void }) {
  const [ethBal, setEthBal] = useState<bigint | null>(null);
  const [wethBal, setWethBal] = useState<bigint | null>(null);
  const [amount, setAmount] = useState('0.01');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');

  const loadBalances = useCallback(async () => {
    if (!wallet) { setEthBal(null); setWethBal(null); return; }
    try {
      const [eth, weth] = await Promise.all([
        publicClient.getBalance({ address: wallet.address }),
        publicClient.readContract({ address: WETH, abi: wethWrapAbi, functionName: 'balanceOf', args: [wallet.address] }),
      ]);
      setEthBal(eth);
      setWethBal(weth);
    } catch { /* keep the last values shown */ }
  }, [wallet]);

  useEffect(() => { loadBalances(); }, [loadBalances]);

  const doWrap = async (mode: 'wrap' | 'unwrap') => {
    if (!wallet) return;
    setErr(''); setDone(''); setBusy(mode);
    try {
      if (wallet.chainId !== CHAIN_ID) throw new Error(`Wallet is on chain ${wallet.chainId} — switch to GIWA Sepolia (91342) first.`);
      const value = parseEther(amount.trim() || '0');
      if (value <= 0n) throw new Error('Enter an amount above zero.');
      if (mode === 'wrap') {
        const calldata = encodeFunctionData({ abi: wethWrapAbi, functionName: 'deposit' });
        const h = await sendWalletTx({ to: WETH, data: calldata, value }, wallet.address);
        recordTx('Wrap ETH → WETH', h);
        const receipt = await waitReceipt(h);
        if (receipt.status !== 'success') throw new Error('Wrap transaction reverted on-chain.');
        setDone(`Wrapped ${fmtEth(value)} ETH into WETH.`);
      } else {
        const calldata = encodeFunctionData({ abi: wethWrapAbi, functionName: 'withdraw', args: [value] });
        const h = await sendWalletTx({ to: WETH, data: calldata }, wallet.address);
        recordTx('Unwrap WETH → ETH', h);
        const receipt = await waitReceipt(h);
        if (receipt.status !== 'success') throw new Error('Unwrap transaction reverted on-chain.');
        setDone(`Unwrapped ${fmtEth(value)} WETH back to ETH.`);
      }
      loadBalances();
    } catch (e) { setErr(e instanceof Error ? e.message.slice(0, 220) : String(e)); }
    setBusy('');
  };

  return (
    <section className="card" id="wrap-eth">
      <h2>Wrap ETH ↔ WETH</h2>
      <p className="muted">Curve trades on RantauPad settle in WETH, while your wallet holds native ETH for gas. Wrap exactly what you need here — this calls <code>deposit()</code> / <code>withdraw()</code> on the canonical WETH contract (<a href={explorerAddr(WETH)} target="_blank" rel="noreferrer">{shortAddr(WETH)}</a>) through your wallet. 1 ETH = 1 WETH, always redeemable 1:1.</p>
      {!wallet && <p className="muted">Connect your wallet to see your ETH and WETH balances and wrap from here.</p>}
      {wallet && (
        <>
          <div className="grid">
            <KV k="Native ETH" v={ethBal !== null ? `${fmtEth(ethBal)} ETH` : 'loading…'} />
            <KV k="WETH balance" v={wethBal !== null ? `${fmtEth(wethBal)} WETH` : 'loading…'} />
          </div>
          <div className="row">
            <input className="input" style={{ width: 140 }} value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount in ETH" />
            <span className="muted">ETH</span>
            <button className="btn gold" onClick={() => doWrap('wrap')} disabled={busy !== ''}>{busy === 'wrap' ? 'Confirm in wallet…' : 'Wrap → WETH'}</button>
            <button className="btn ghost" onClick={() => doWrap('unwrap')} disabled={busy !== ''}>{busy === 'unwrap' ? 'Confirm in wallet…' : 'Unwrap → ETH'}</button>
            <button className="btn ghost" onClick={loadBalances}>Refresh balances</button>
          </div>
        </>
      )}
      {err && <p className="err">{err}</p>}
      {done && <p className="ok-text">{done}</p>}
    </section>
  );
}
