import { useCallback, useEffect, useMemo, useState } from 'react';
import { encodeFunctionData, isAddress, parseUnits, type Address, type Hex } from 'viem';
import {
  BLOCKED_CONFIG, CHAIN_ID, EXPLORER, FACTORY, SDK_VERSION, WETH, ZERO,
  ammoraLaunchFactoryV4Abi, ammoraLaunchPoolV4Abi, erc20Abi,
  explorerAddr, explorerTx, fmtUnits, graduationOf, loadConfig, loadCurveState,
  loadDeploymentStatus, loadTokenMeta, fetchLatestLaunches, predictLaunch, quoteCurve, readAllowance,
  shortAddr, type CurveState, type DeploymentStatus, type Launch, type LaunchConfig,
} from './lib/ammora';
import { connectWallet, fmtEth, hasWallet, refreshWallet, sendWalletTx, waitReceipt, type WalletState } from './lib/wallet';
import './App.css';

interface TxRecord { label: string; hash: Hex }

export default function App() {
  const [wallet, setWallet] = useState<WalletState | null>(null);
  const [walletErr, setWalletErr] = useState('');
  const [status, setStatus] = useState<DeploymentStatus | null>(null);
  const [statusErr, setStatusErr] = useState('');
  const [launches, setLaunches] = useState<Launch[]>([]);
  const [launchErr, setLaunchErr] = useState('');
  const [loadingLaunches, setLoadingLaunches] = useState(false);
  const [search, setSearch] = useState('');
  const [sortAsc, setSortAsc] = useState(false);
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

  useEffect(() => {
    loadDeploymentStatus().then(setStatus).catch((e) => setStatusErr(e instanceof Error ? e.message : String(e)));
  }, []);

  const loadLaunches = useCallback(async () => {
    setLoadingLaunches(true); setLaunchErr('');
    try {
      const list = await fetchLatestLaunches(12, 6);
      setLaunches(list);
      for (const l of list) {
        loadTokenMeta(l.token).then((m) => {
          setLaunches((prev) => prev.map((p) => (p.token === l.token ? { ...p, name: m.name, symbol: m.symbol } : p)));
        }).catch(() => undefined);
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
    return base;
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

      <section className="card">
        <h2>Live network — GIWA Sepolia</h2>
        {statusErr && <p className="err">Deployment read failed: {statusErr}</p>}
        {!status && !statusErr && <p className="muted">Reading the Ammora deployment from the SDK catalog and verifying V4 core bindings on-chain…</p>}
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

      <section className="card">
        <div className="row-between">
          <h2>Latest launches</h2>
          <button className="btn ghost" onClick={loadLaunches} disabled={loadingLaunches}>{loadingLaunches ? 'Scanning…' : 'Refresh'}</button>
        </div>
        <p className="muted">Read live from <code>LaunchCreated</code> events of the Ammora V4 LaunchFactory, scanning backwards in bounded 2,000-block chunks. Select a launch to inspect its graduation meter and trade it below.</p>
        <div className="row">
          <input className="input grow" placeholder="Search by token name, symbol, address, creator, or Config ID" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button className="btn ghost" onClick={() => setSortAsc((s) => !s)}>{sortAsc ? 'Oldest first' : 'Newest first'}</button>
        </div>
        {launchErr && <p className="err">{launchErr}</p>}
        <div className="launch-list">
          {filtered.map((l) => (
            <button key={l.txHash + l.token} className={`launch ${selectedCurve === l.curve ? 'sel' : ''}`} onClick={() => setSelectedCurve(l.curve)}>
              <span className="launch-main">
                <strong>{l.name ? `${l.name} (${l.symbol})` : shortAddr(l.token)}</strong>
                <span className="muted">token {shortAddr(l.token)} · curve {shortAddr(l.curve)} · Config #{l.configId.toString()}</span>
              </span>
              <span className="muted">block {l.blockNumber.toString()}</span>
            </button>
          ))}
          {!loadingLaunches && filtered.length === 0 && <p className="muted">No launches found in the scanned range.</p>}
        </div>
      </section>

      <CurvePanel curveAddr={selectedCurve} onCurveChange={setSelectedCurve} wallet={wallet} recordTx={recordTx} />
      <CreateToken wallet={wallet} recordTx={recordTx} />

      <section className="card">
        <h2>Proof &amp; transparency</h2>
        <div className="grid">
          <KV k="Ammora SDK" v={`@ammora-protocol/sdk ${SDK_VERSION} (exact pin)`} />
          <KV k="Chain" v={`GIWA Sepolia · ${CHAIN_ID} · testnet only — assets have no real value`} />
          <KV k="Docs" v="docs.ammora.org" link="https://docs.ammora.org/" />
          <KV k="Explorer" v={EXPLORER} link={EXPLORER} />
          <KV k="Source code" v="This project is open source — see the repository that hosts this page (README.md)." />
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

function KV({ k, v, link }: { k: string; v: string; link?: string }) {
  return (
    <div className="kv">
      <span className="k">{k}</span>
      {link ? <a className="v mono" href={link} target="_blank" rel="noreferrer">{v}</a> : <span className="v">{v}</span>}
    </div>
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
    <section className="card">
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

  const blocked = cfg?.blocked ?? false;
  const checks: { ok: boolean; label: string; editable?: boolean }[] = [
    { ok: !!cfg && !blocked, label: blocked ? `Config matches the blocked Config #6 identity (hash ${shortAddr(BLOCKED_CONFIG.configHash)}) — HARD BLOCKED by the docs graduation notice` : 'Config is not the blocked Config #6' },
    { ok: !!cfg?.enabled, label: cfg ? (cfg.enabled ? 'Config is enabled on-chain' : 'Config is DISABLED on-chain') : 'Config enabled (load a Config first)' },
    { ok: !!cfg && cfg.quoteToken.toLowerCase() === WETH.toLowerCase(), label: 'Quote asset is WETH (0x4200…0006) — creation and trading settle in WETH' },
    { ok: wethAck, label: 'I understand: native ETH only pays gas + the pool creation fee; it is not the settlement asset', editable: true },
    { ok: name.trim().length > 0 && symbol.trim().length > 0, label: 'Token name and symbol are filled in' },
    { ok: !!wallet && wallet.chainId === CHAIN_ID, label: wallet ? (wallet.chainId === CHAIN_ID ? 'Wallet is on GIWA Sepolia (91342)' : `Wallet is on chain ${wallet.chainId} — switch to 91342`) : 'Wallet connected on GIWA Sepolia (91342)' },
  ];
  const allOk = checks.every((c) => c.ok);

  const buildPlan = async () => {
    if (!cfg || !wallet) return;
    setBusy('plan'); setCfgErr('');
    try {
      const pred = await predictLaunch(wallet.address, cfg.configId, metadataURI || '');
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
        args: [name.trim(), symbol.trim().toUpperCase(), metadataURI || '', cfg.configId],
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
    <section className="card">
      <h2>Create token</h2>
      <p className="muted">Launches a new token + ALC curve on the Ammora V4 factory using an existing registry Config. The plan is built from live chain state and the SDK&apos;s predicted-launch helper; only your wallet can sign and send it.</p>
      <div className="row">
        <label className="lbl">Config ID <input className="input" style={{ width: 100 }} value={configIdStr} onChange={(e) => setConfigIdStr(e.target.value.replace(/[^0-9]/g, ''))} /></label>
        <button className="btn ghost" onClick={loadCfg}>Load Config</button>
        <label className="lbl grow">Token name <input className="input grow" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Rantau Token" /></label>
        <label className="lbl">Symbol <input className="input" style={{ width: 100 }} value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="RTU" /></label>
      </div>
      <div className="row">
        <label className="lbl grow">Metadata URI (optional) <input className="input grow mono" value={metadataURI} onChange={(e) => setMetadataURI(e.target.value)} placeholder="ipfs://… or https://…" /></label>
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
            <p>Plan review — predicted token <a href={explorerAddr(plan.token)} target="_blank" rel="noreferrer">{plan.token}</a>, predicted curve <a href={explorerAddr(plan.curve)} target="_blank" rel="noreferrer">{plan.curve}</a>, value {fmtUnits(plan.value, 18)} ETH (pool creation fee). Prediction is nonce-sensitive; the confirmed <code>LaunchCreated</code> receipt is the final identity.</p>
            <button className="btn gold" onClick={confirmCreate} disabled={busy !== ''}>{busy === 'send' ? 'Confirm in wallet…' : 'Confirm launch in wallet'}</button>
          </div>
        )}
      </div>
      {done && <p className="ok-text">{done}</p>}
    </section>
  );
}
