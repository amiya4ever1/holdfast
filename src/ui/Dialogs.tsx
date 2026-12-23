import { useEffect, useRef, useState } from 'react'
import { clusters, MAX_FILE, PRIORITY } from '../brand'
import { closeDialog, connectNamed, copy, disconnect, get, keeps, linkTo, message, publish, rpc, set, setRpc, toast, useApp, view } from '../state'
import { hashOf, lock, passphrase } from '../lib/codec'
import { cleanName, piecesOf } from '../lib/protocol'
import { has, type Draft } from '../lib/writer'
import { guessType, short, size, sol, span } from '../lib/kinds'
import { isAddress } from '../lib/tx'
import { onWallets, usable } from '../lib/wallets'
import { local } from '../lib/store'
import { Icon } from './icons'
import { usePlan } from './plan'
import { Copy, Dialog, explorer, Out, Pieces } from './bits'

// ------------------------------------------------------------------ publish

export function Publish() {
  const { wallet, balance, cluster, droppedFile, customRpc, relay, jobs } = useApp(s => s)
  const [file, setFile] = useState<File | null>(droppedFile), [name, setName] = useState(droppedFile?.name ?? '')
  const [locked, setLocked] = useState(false), [pass, setPass] = useState('')
  const [agree, setAgree] = useState(false), [busy, setBusy] = useState(''), [failed, setError] = useState(''), [jobId, setJobId] = useState('')
  const [over, setOver] = useState(false)
  const pick = useRef<HTMLInputElement>(null)
  const { plan, price: q, rent, seconds, error: unfit } = usePlan(file, name, locked), error = failed || unfit
  const ready = keeps({ customRpc, relay }, cluster)
  const choose = (f?: File | null) => { if (f) { setFile(f); setName(f.name); setError('') } }
  const poor = q && balance != null && balance < q.total + rent
  const weak = locked && pass.length < 12
  const job = jobs.find(j => j.id === jobId)

  async function go() {
    if (!file || !plan) return
    setError(''); setBusy('Preparing the pieces')
    try {
      const clean = cleanName(name), type = guessType(file)
      const body = locked ? await lock(file, clean, type, pass) : plan.packed ?? file
      const draft: Draft = {
        name: locked ? 'Locked file' : clean, type: locked ? 'application/octet-stream' : type, size: locked ? body.size : file.size,
        body: body.size, pieces: piecesOf(body.size), hash: await hashOf(body), gz: !locked && !!plan.packed, locked,
      }
      setBusy(`Approve it in ${wallet!.name}`)
      const j = await publish(draft, body, PRIORITY)
      setJobId(j.id)
    } catch (e) { setError(/reject|denied|cancel/i.test(message(e)) && !/Solana/.test(message(e)) ? 'You declined in the wallet. Nothing was spent.' : message(e)) }
    setBusy('')
  }
  if (job) {
    const n = job.state === 'sealed' ? job.pieces : job.count
    return (
      <Dialog title={job.state === 'sealed' ? 'On chain' : 'Writing to Solana'}>
        <div className="body">
          <p className="lead">{job.state === 'sealed' ? <><b>{job.name}</b> is written, sealed and checkable by anyone.</> : job.state === 'paused' ? <>Paused. {job.error}</> : <>Keep this tab open. If it closes, the rest is written when you come back.</>}</p>
          <div className="bigpieces" style={{ height: job.pieces < 40 ? 44 : 154 }}><Pieces total={job.pieces} have={k => job.state === 'sealed' || has(job, k)} tone="write" fit /></div>
          <p className="split"><span>{n.toLocaleString()} of {job.pieces.toLocaleString()} pieces confirmed</span><span>{job.state === 'writing' && n < job.pieces ? `About ${span((job.pieces - n) * rpc(job.cluster).pace)} left` : ''}</span></p>
        </div>
        <footer>
          {job.state === 'sealed' && <button className="btn" onClick={() => copy(linkTo(job.id), 'Link')}><Icon n="link" />Copy link</button>}
          <button className="btn main" onClick={() => (job.state === 'sealed' ? view(job.id) : closeDialog())}>{job.state === 'sealed' ? 'Open the file' : 'Keep browsing'}</button>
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
          {file ? <span><b>{file.name}</b><small>{size(file.size)}. Press to choose another.</small></span> : <span><b>Drop a file here, or press to choose</b><small>Any kind, up to {size(MAX_FILE)}</small></span>}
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
            <div><dt>Pieces</dt><dd>{plan ? `${plan.pieces.toLocaleString()}${plan.packed ? `, packed to ${size(plan.body)}` : ''}` : '…'}</dd></div>
            <div><dt>Time to write</dt><dd>{plan ? `about ${span(seconds)}` : '…'}</dd></div>
            <div><dt>Network fees</dt><dd>{q ? `${sol(q.fees)} SOL` : '…'}</dd></div>
            <div><dt>Held while writing, then returned</dt><dd>{q ? `${sol(q.held)} SOL` : '…'}</dd></div>
            <div className="sum"><dt>Leaves your wallet now</dt><dd>{q ? `${sol(q.total)} SOL` : '…'}<small>Real SOL</small></dd></div>
          </dl>
          {seconds > 1800 && <p className="dim">This computer has to stay on, with this tab open, for all of that time. If it closes, writing goes on when you come back in the same browser.</p>}
          <label className="check"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} /><span>I may share this file. I know it becomes public and cannot be deleted, and that this software has not been audited.</span></label>
        </>}
        {!ready && <div className="notice"><p><b>Publishing is not switched on here yet.</b> {file && 'The price is real. '}A file can only be read back from an RPC that keeps old transactions and this site has none yet.</p>
          <div className="row"><button className="btn small" onClick={() => set({ dialog: 'settings', droppedFile: file })}>Use my own RPC</button></div></div>}
        {poor && <p className="warn">This wallet holds {sol(balance!)} SOL, which is not enough. It needs {sol(q.total + rent)}.</p>}
        {error && <p className="warn" role="alert">{error}</p>}
      </div>
      <footer>
        <span className="who">{wallet ? <>{wallet.name}, <span className="mono">{short(wallet.address)}</span></> : 'No wallet connected'}</span>
        {!wallet ? <button className="btn main" onClick={() => set({ dialog: 'wallet', droppedFile: file })}>Connect a wallet</button>
          : <button className="btn main" disabled={!q || !!busy || !agree || !!poor || weak || !ready || !name.trim()} onClick={go}>{busy || 'Sign and publish'}</button>}
      </footer>
    </Dialog>
  )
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
        </div>
        {error && <p className="warn" role="alert">{error}</p>}
        <p className="dim">Connecting shares your address and nothing else. You are asked to sign only when you publish a file.</p>
      </div>
    </Dialog>
  )
}

// ------------------------------------------------------------------ small ones

export function Settings() {
  const { cluster, customRpc, hiddenHere, relay } = useApp(s => s)
  const [url, setUrl] = useState(customRpc[cluster] ?? ''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { setUrl(customRpc[cluster] ?? ''); setError('') }, [cluster, customRpc])
  const apply = async (v: string) => { setBusy(true); setError(''); try { await setRpc(cluster, v.trim()); toast(v ? 'Using your RPC' : 'Using the shared RPC') } catch (e) { setError(message(e)) } setBusy(false) }
  return (
    <Dialog title="Network">
      <div className="body">
        <form onSubmit={e => { e.preventDefault(); apply(url) }}>
          <label className="field"><span>Mainnet RPC address</span><input className="mono" placeholder={clusters[cluster].rpc} value={url} onChange={e => setUrl(e.target.value)} spellCheck={false} /></label>
          <p className="dim">{relay ? 'Empty means the one this site provides.' : 'The public one shows live slots, prices and balances. To write and read files, enter one that keeps old transactions.'} The address stays in this browser.</p>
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
  const a = v.trim().split('/').pop()!, ok = isAddress(a)
  return (
    <Dialog title="Open by address">
      <form onSubmit={e => { e.preventDefault(); view(a) }}>
        <div className="body"><label className="field"><span>File address, or a link to a file</span><input className="mono" value={v} onChange={e => setV(e.target.value)} autoFocus spellCheck={false} /></label>{v && !ok && <p className="dim">A file address is 32 to 44 letters and digits.</p>}</div>
        <footer><button className="btn main" disabled={!ok}>Open</button></footer>
      </form>
    </Dialog>
  )
}
