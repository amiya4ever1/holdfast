import { useEffect, useMemo, useRef, useState } from 'react'
import { brand, clusters, MAX_CUSTOM, MAX_PUBLIC, type ClusterId } from '../brand'
import { closeDialog, connectNamed, contents, copy, disconnect, download, get, linkTo, loadBalance, message, publish, rpc, set, setCluster, setRpc, toast, useApp, view } from '../state'
import { gzip, hex, lock, passphrase, sha256, unlock } from '../lib/codec'
import { cleanName, piecesOf, type Entry } from '../lib/protocol'
import { quote, type Draft } from '../lib/writer'
import { guessType, kindOf, short, size, sol, span } from '../lib/kinds'
import { isAddress } from '../lib/tx'
import { onWallets, usable } from '../lib/wallets'
import { local } from '../lib/store'
import { Icon, Logo } from './icons'
import { Copy, Dialog, explorer, Out, Pieces } from './bits'

// ------------------------------------------------------------------ publish

export function Publish() {
  const { wallet, balance, cluster, droppedFile, customRpc, jobs } = useApp(s => s)
  const [file, setFile] = useState<File | null>(droppedFile), [name, setName] = useState(droppedFile?.name ?? '')
  const [locked, setLocked] = useState(false), [pass, setPass] = useState('')
  const [plan, setPlan] = useState<{ body: number; pieces: number; gz: boolean } | null>(null), [rent, setRent] = useState(0)
  const [agree, setAgree] = useState(false), [busy, setBusy] = useState(''), [error, setError] = useState(''), [jobId, setJobId] = useState('')
  const [over, setOver] = useState(false)
  const pick = useRef<HTMLInputElement>(null)
  const shared = !customRpc[cluster] && clusters[cluster].publicRpc, max = shared ? MAX_PUBLIC : MAX_CUSTOM, priority = cluster === 'mainnet' ? 5_000 : 0
  const choose = (f?: File | null) => { if (f) { setFile(f); setName(f.name); setError(''); setPlan(null) } }

  useEffect(() => { setRent(0); rpc().rent().then(setRent, e => setError(message(e))) }, [cluster, customRpc])
  useEffect(() => {
    if (!file) return
    let live = true
    if (file.size === 0) return setError('This file is empty.')
    if (file.size > max) { setPlan(null); return setError(`This file is ${size(file.size)}. The limit here is ${size(max)}.`) }
    setError('')
    ;(async () => {
      const raw = new Uint8Array(await file.arrayBuffer())
      if (locked) { const n = raw.length + 54 + new TextEncoder().encode(JSON.stringify({ name: cleanName(name), type: guessType(file) })).length; if (live) setPlan({ body: n, pieces: piecesOf(n), gz: false }); return }
      const z = await gzip(raw), gz = z.length < raw.length * 0.95, n = gz ? z.length : raw.length
      if (live) setPlan({ body: n, pieces: piecesOf(n), gz })
    })().catch(e => live && setError(message(e)))
    return () => { live = false }
  }, [file, locked, max, name])

  const q = plan && rent ? quote(plan.pieces, rent, priority) : null
  const poor = q && balance != null && balance < q.total + rent
  const weak = locked && pass.length < 12
  const job = jobs.find(j => j.id === jobId)

  async function go() {
    if (!file || !plan) return
    setError(''); setBusy('Preparing the pieces')
    try {
      const raw = new Uint8Array(await file.arrayBuffer()), clean = cleanName(name), type = guessType(file)
      const body = locked ? await lock(raw, clean, type, pass) : plan.gz ? await gzip(raw) : raw
      const draft: Draft = {
        name: locked ? 'Locked file' : clean, type: locked ? 'application/octet-stream' : type, size: locked ? body.length : raw.length,
        body: body.length, pieces: piecesOf(body.length), hash: hex(await sha256(body)), gz: !locked && plan.gz, locked,
      }
      setBusy(wallet?.test ? 'Waiting for the network' : `Approve it in ${wallet!.name}`)
      const j = await publish(draft, body, priority)
      setJobId(j.id)
    } catch (e) { setError(/reject|denied|cancel/i.test(message(e)) && !/Solana/.test(message(e)) ? 'You declined in the wallet. Nothing was spent.' : message(e)) }
    setBusy('')
  }
  if (job) {
    const n = job.state === 'sealed' ? job.pieces : Object.keys(job.done).length
    return (
      <Dialog title={job.state === 'sealed' ? 'On chain' : 'Writing to Solana'}>
        <div className="body">
          <p className="lead">{job.state === 'sealed' ? <><b>{job.name}</b> is written, sealed and checkable by anyone.</> : job.state === 'paused' ? <>Paused. {job.error}</> : <>Keep this tab open. If it closes, the rest is written when you come back.</>}</p>
          <div className="bigpieces" style={{ height: job.pieces < 40 ? 44 : 154 }}><Pieces total={job.pieces} have={k => job.state === 'sealed' || !!job.done[k]} tone="write" fit /></div>
          <p className="split"><span>{n.toLocaleString()} of {job.pieces.toLocaleString()} pieces confirmed</span><span>{job.state === 'writing' && n < job.pieces ? `About ${span((job.pieces - n) * (shared ? 0.29 : 0.04))} left` : ''}</span></p>
        </div>
        <footer>
          {job.state === 'sealed' && <button className="btn" onClick={() => copy(linkTo(job.id), 'Link')}><Icon n="link" />Copy link</button>}
          <button className="btn main" onClick={() => (job.state === 'sealed' ? view(job.id) : closeDialog())}>{job.state === 'sealed' ? 'Open the file' : 'Continue in the library'}</button>
        </footer>
      </Dialog>
    )
  }
  return (
    <Dialog title="Publish a file">
      <div className="body">
        <button className={`drop ${over ? 'over' : ''} ${file ? 'has' : ''}`} onClick={() => pick.current!.click()} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
          onDrop={e => { e.preventDefault(); e.stopPropagation(); setOver(false); choose(e.dataTransfer.files[0]) }}>
          <Icon n={file ? 'document' : 'publish'} s={22} />
          {file ? <span><b>{file.name}</b><small>{size(file.size)}. Press to choose another.</small></span> : <span><b>Drop a file here, or press to choose</b><small>Any kind, up to {size(max)}{shared ? ' on the shared RPC' : ''}</small></span>}
        </button>
        <input ref={pick} type="file" hidden onChange={e => choose(e.target.files?.[0])} />
        {file && <>
          <label className="field"><span>Name{locked ? ' (sealed inside, nobody sees it)' : ' on chain'}</span><input value={name} maxLength={80} onChange={e => setName(e.target.value)} /></label>
          <label className="check"><input type="checkbox" checked={locked} onChange={e => { setLocked(e.target.checked); if (e.target.checked && !pass) setPass(passphrase()) }} /><span>Lock with a password</span></label>
          {locked && <div className="lockbox">
            <label className="field"><span>Password, at least 12 characters</span><span className="row"><input className="mono" value={pass} onChange={e => setPass(e.target.value)} spellCheck={false} autoComplete="off" /><button className="btn small" onClick={() => setPass(passphrase())}>Generate</button><Copy text={pass} what="Password" /></span></label>
            <p className="dim">Save it now. It never leaves this browser, so nobody can recover it for you.</p>
          </div>}
          <dl className="price">
            <div><dt>Pieces</dt><dd>{plan ? `${plan.pieces.toLocaleString()}${plan.gz ? `, packed to ${size(plan.body)}` : ''}` : '…'}</dd></div>
            <div><dt>Time to write</dt><dd>{plan ? `about ${span(plan.pieces * (shared ? 0.29 : 0.04) + 5)}` : '…'}</dd></div>
            <div><dt>Network fees</dt><dd>{q ? `${sol(q.fees)} SOL` : '…'}</dd></div>
            <div><dt>Held while writing, then returned</dt><dd>{q ? `${sol(q.held)} SOL` : '…'}</dd></div>
            <div className="sum"><dt>Leaves your wallet now</dt><dd>{q ? `${sol(q.total)} SOL` : '…'}<small>{cluster === 'devnet' ? 'Devnet SOL, which has no value' : 'Real SOL on Mainnet'}</small></dd></div>
          </dl>
          <label className="check"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} /><span>I may share this file. I know it becomes public and cannot be deleted{cluster === 'mainnet' ? ', and that this software has not been audited' : ''}.</span></label>
        </>}
        {cluster === 'mainnet' && shared && <p className="warn">Publishing on Mainnet needs an RPC of your own. The shared one does not keep the data files are read back from. <button className="text" onClick={() => set({ dialog: 'settings' })}>Set an RPC</button></p>}
        {poor && <p className="warn">This wallet holds {sol(balance!)} SOL, which is not enough. {cluster === 'devnet' && <TestSol />}</p>}
        {error && <p className="warn" role="alert">{error}</p>}
      </div>
      <footer>
        <span className="who">{wallet ? <>{wallet.name}, <span className="mono">{short(wallet.address)}</span></> : 'No wallet connected'} on {clusters[cluster].label}</span>
        {!wallet ? <button className="btn main" onClick={() => set({ dialog: 'wallet', droppedFile: file })}><Icon n="wallet" />Connect a wallet</button>
          : <button className="btn main" disabled={!q || !!busy || !agree || !!poor || weak || (cluster === 'mainnet' && shared) || !name.trim()} onClick={go}>{busy || 'Sign and publish'}</button>}
      </footer>
    </Dialog>
  )
}
function TestSol() {
  const wallet = useApp(s => s.wallet)
  const [st, setSt] = useState('')
  const ask = async () => {
    setSt('Asking the faucet…')
    try {
      const sig = await rpc('devnet').call<string>('requestAirdrop', [wallet!.address, 1_000_000_000], 1)
      for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 1500)); const [s] = await rpc('devnet').statuses([sig]); if (s?.confirmationStatus && s.confirmationStatus !== 'processed') break }
      await loadBalance(); setSt('')
    } catch { setSt('limit') }
  }
  if (st === 'limit') return <>The built-in faucet is at its limit. <Out href="https://faucet.solana.com">Use the Solana faucet</Out> with <span className="mono">{short(wallet!.address)}</span><Copy text={wallet!.address} what="Address" /> <button className="text" onClick={() => { setSt(''); loadBalance() }}>Check again</button></>
  return <button className="text" disabled={!!st} onClick={ask}>{st || 'Get free test SOL'}</button>
}

// ------------------------------------------------------------------ wallet

export function WalletDialog() {
  const { wallet, balance, cluster, droppedFile } = useApp(s => s)
  const [list, setList] = useState(usable), [busy, setBusy] = useState(''), [error, setError] = useState('')
  useEffect(() => onWallets(() => setList(usable())), [])
  const back = () => (droppedFile ? set({ dialog: 'publish' }) : closeDialog())
  const join = async (n: string) => {
    setBusy(n); setError('')
    try { await connectNamed(n); if (get().wallet) back() } catch (e) { setError(/reject|denied|cancel/i.test(message(e)) ? 'The wallet declined the connection.' : message(e)) }
    setBusy('')
  }
  if (wallet) return (
    <Dialog title={wallet.name}>
      <div className="body">
        <p className="balance">{balance == null ? '…' : sol(balance)} <span>SOL on {clusters[cluster].label}</span></p>
        <p className="mono addr">{wallet.address}<Copy text={wallet.address} what="Address" /></p>
        {cluster === 'devnet' && <p><TestSol /></p>}
        {wallet.test && <p className="dim">This wallet’s key sits in this browser’s storage. Use it for trying things on Devnet, never for real SOL.</p>}
      </div>
      <footer><Out href={explorer('address', wallet.address)}>View in Explorer</Out><button className="btn" onClick={() => { disconnect(); closeDialog() }}>Disconnect</button></footer>
    </Dialog>
  )
  const here = encodeURIComponent(location.href), origin = encodeURIComponent(location.origin)
  const phone = matchMedia('(pointer: coarse)').matches
  return (
    <Dialog title="Connect a wallet">
      <div className="body">
        <div className="wallets">
          {list.map(w => <button key={w.name} onClick={() => join(w.name)} disabled={!!busy}><img src={w.icon} alt="" /><span>{w.name}</span><small>{busy === w.name ? 'Waiting for the wallet' : 'Detected'}</small></button>)}
          {!list.length && phone && <><a href={`https://phantom.app/ul/browse/${here}?ref=${origin}`}><span>Open in Phantom</span><Icon n="out" /></a><a href={`https://solflare.com/ul/v1/browse/${here}?ref=${origin}`}><span>Open in Solflare</span><Icon n="out" /></a></>}
          {!list.length && !phone && <p className="dim">No Solana wallet was found in this browser. Install <Out href="https://phantom.com/download">Phantom</Out>, <Out href="https://solflare.com/download">Solflare</Out> or <Out href="https://backpack.app/download">Backpack</Out>, then reload this page.</p>}
          <button onClick={() => join('test')} disabled={!!busy}><Logo s={28} /><span>Test wallet</span><small>Made in this browser, Devnet only</small></button>
        </div>
        {error && <p className="warn" role="alert">{error}</p>}
        <p className="dim">Connecting shares your address and nothing else. You are asked to sign only when you publish a file.{cluster === 'devnet' && list.length > 0 && ' This site is on Devnet, so switch your wallet to Devnet too.'}</p>
      </div>
    </Dialog>
  )
}

// ------------------------------------------------------------------ viewer

/** Pages come from strangers. They get no network, no storage and no way out of their frame. */
const CAGE = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' data: blob:; style-src 'unsafe-inline' data:; img-src data: blob:; media-src data: blob:; font-src data:; worker-src blob:; form-action 'none'">`
export function Viewer() {
  const address = useApp(s => s.viewing), r = useApp(s => s.reading[s.viewing])
  const [file, setFile] = useState<{ entry: Entry; name: string; type: string; bytes: Uint8Array; sealed: boolean } | null>(null), [error, setError] = useState('')
  const [pass, setPass] = useState(''), [busy, setBusy] = useState(false)
  const load = () => { setFile(null); setError(''); contents(address).then(c => setFile({ entry: c.entry, name: c.entry.name, type: c.entry.type, bytes: c.bytes, sealed: c.entry.locked }), e => setError(message(e))) }
  useEffect(load, [address])
  const kind = file && !file.sealed ? kindOf(file.type, file.name) : null
  const url = useMemo(() => file && !file.sealed && kind && ['video', 'audio', 'image'].includes(kind) ? URL.createObjectURL(new Blob([file.bytes as BlobPart], { type: file.type }))
    : file && kind === 'document' && /\.pdf$|^application\/pdf$/.test(file.type === 'application/pdf' ? file.type : file.name.toLowerCase()) ? URL.createObjectURL(new Blob([file.bytes as BlobPart], { type: 'application/pdf' })) : '', [file])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  const open = async () => {
    setBusy(true); setError('')
    try { const u = await unlock(file!.bytes, pass); setFile({ ...file!, name: cleanName(u.name), type: u.type, bytes: u.bytes, sealed: false }) } catch (e) { setError(message(e)) }
    setBusy(false)
  }
  const isText = kind === 'document' && !url && (file!.type.startsWith('text/') || /json/.test(file!.type) || /\.(txt|md|csv|json)$/i.test(file!.name))
  return (
    <Dialog wide className="viewer" title={file?.name ?? 'Opening file'}>
      <div className="stage">
        {error && !file ? <div className="center"><p className="warn">{error}</p><button className="btn" onClick={load}>Try again</button></div>
          : !file ? <div className="center reading"><Pieces total={r?.of || 1} have={r?.have || 0} fit /><p>{r?.of ? `${r.have.toLocaleString()} of ${r.of.toLocaleString()} pieces` : 'Looking up its transactions'}</p></div>
          : file.sealed ? <form className="center unlock" onSubmit={e => { e.preventDefault(); open() }}>
              <Icon n="locked" s={34} /><h3>This file is locked</h3>
              <input className="mono" type="password" placeholder="Password" aria-label="Password" value={pass} onChange={e => setPass(e.target.value)} autoFocus autoComplete="off" />
              <button className="btn main" disabled={!pass || busy}>{busy ? 'Opening' : 'Unlock'}</button>
              {error && <p className="warn" role="alert">{error}</p>}
              {address === 'sample-locked' && <p className="dim">For this sample it is <button type="button" className="text mono" onClick={() => setPass('stone-and-kelp-42')}>stone-and-kelp-42</button></p>}
            </form>
          : kind === 'video' ? <video src={url} controls autoPlay loop />
          : kind === 'audio' ? <div className="center"><Icon n="audio" s={40} /><audio src={url} controls /></div>
          : kind === 'image' ? <img src={url} alt={file.name} />
          : kind === 'page' ? <iframe title={file.name} sandbox="allow-scripts allow-pointer-lock" srcDoc={CAGE + new TextDecoder().decode(file.bytes)} />
          : url ? <iframe title={file.name} src={url} />
          : isText ? <pre>{new TextDecoder().decode(file.bytes.slice(0, 500_000))}</pre>
          : <div className="center"><Icon n="other" s={40} /><p>This kind of file has no preview. Download it to open it.</p></div>}
      </div>
      <footer>
        <span className={file ? 'okay who' : 'who'}>{file && <><Icon n="chain" />SHA-256 matches{address.startsWith('sample-') ? '. Bundled sample, not on chain' : ''}</>}{kind === 'page' && '. Runs without network access; never type a seed phrase into a page'}</span>
        <button className="btn" onClick={() => copy(linkTo(address), 'Link')}><Icon n="link" />Copy link</button>
        <button className="btn main" disabled={!file || file.sealed} onClick={() => download(file!.bytes, file!.name)}><Icon n="download" />Download</button>
      </footer>
    </Dialog>
  )
}

// ------------------------------------------------------------------ small ones

export function Settings() {
  const { cluster, customRpc, hiddenHere } = useApp(s => s)
  const [url, setUrl] = useState(customRpc[cluster] ?? ''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { setUrl(customRpc[cluster] ?? ''); setError('') }, [cluster, customRpc])
  const apply = async (v: string) => { setBusy(true); setError(''); try { await setRpc(cluster, v.trim()); toast(v ? 'Using your RPC' : 'Using the shared RPC') } catch (e) { setError(message(e)) } setBusy(false) }
  return (
    <Dialog title="Network">
      <div className="body">
        <div className="seg" role="radiogroup" aria-label="Network">{(Object.keys(clusters) as ClusterId[]).map(c => <button key={c} role="radio" aria-checked={c === cluster} onClick={() => setCluster(c)}>{clusters[c].label}<small>{c === 'devnet' ? 'Free test SOL' : 'Real SOL'}</small></button>)}</div>
        <form onSubmit={e => { e.preventDefault(); apply(url) }}>
          <label className="field"><span>RPC address for {clusters[cluster].label}</span><input className="mono" placeholder={clusters[cluster].rpc} value={url} onChange={e => setUrl(e.target.value)} spellCheck={false} /></label>
          <p className="dim">Empty means the shared public one, which is slow and limited. An RPC of your own writes about seven times faster and takes files up to {size(MAX_CUSTOM)}. The address stays in this browser.</p>
          {error && <p className="warn" role="alert">{error}</p>}
          <div className="row"><button className="btn main" disabled={busy}>{busy ? 'Checking' : 'Save'}</button>{customRpc[cluster] && <button type="button" className="btn" onClick={() => apply('')}>Use the shared one</button>}</div>
        </form>
        {hiddenHere.length > 0 && <p className="split"><span>{hiddenHere.length} files are hidden on this device.</span><button className="text" onClick={() => { local.set('hidden', []); set({ hiddenHere: [] }) }}>Show them again</button></p>}
      </div>
    </Dialog>
  )
}
export function OpenAddress() {
  const [v, setV] = useState('')
  const a = v.trim().split('/').pop()!, ok = isAddress(a), net = v.match(/\/f\/(devnet|mainnet)\//)?.[1] as ClusterId | undefined
  return (
    <Dialog title="Open by address">
      <form onSubmit={e => { e.preventDefault(); if (net && net !== get().cluster) setCluster(net); view(a) }}>
        <div className="body"><label className="field"><span>File address, or a link to a file</span><input className="mono" value={v} onChange={e => setV(e.target.value)} autoFocus spellCheck={false} /></label>{v && !ok && <p className="dim">A file address is 32 to 44 letters and digits.</p>}</div>
        <footer><button className="btn main" disabled={!ok}>Open</button></footer>
      </form>
    </Dialog>
  )
}
export const About = () => (
  <Dialog title={`About ${brand.name}`}>
    <div className="body about"><Logo s={64} /><h3>{brand.name}</h3><p>{brand.tagline}.</p>
      <p className="dim">Files are written with Solana’s own Memo program. There is no server, no account and no fee on top. The software is young and has not been audited, so start on Devnet.</p>
      {Object.entries(brand.links).filter(([k, v]) => v && k !== 'reportEmail').map(([k, v]) => <Out key={k} href={v}>{k}</Out>)}
      {brand.links.reportEmail && <a href={`mailto:${brand.links.reportEmail}`}>Report a file</a>}</div>
  </Dialog>
)
