import { useEffect, useMemo, useRef, useState } from 'react'
import { clusters } from '../brand'
import { contents, copy, download, linkTo, message, rowsOf, useApp } from '../state'
import { unlock } from '../lib/codec'
import { SAMPLE_PASSWORD } from '../lib/samples'
import { cleanName, type Entry } from '../lib/protocol'
import { date, kindNames, kindOf, short, size } from '../lib/kinds'
import { Icon } from './icons'
import { Copy, explorer, Out, Pieces } from './bits'
import { useItems } from './Library'

/** Pages come from strangers. They get no network, no storage and no way out of their frame. */
const CAGE = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' data: blob:; style-src 'unsafe-inline' data:; img-src data: blob:; media-src data: blob:; font-src data:; worker-src blob:; form-action 'none'">`
interface Open { entry: Entry; name: string; type: string; bytes: Uint8Array; sealed: boolean }

export function FilePage() {
  const address = useApp(s => s.viewing), r = useApp(s => s.reading[s.viewing]), cluster = useApp(s => s.cluster)
  const item = useItems().find(i => i.address === address), sample = address.startsWith('sample-')
  const [file, setFile] = useState<Open | null>(null), [error, setError] = useState(''), [again, setAgain] = useState(0)
  const [pass, setPass] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    setFile(null); setError(''); setPass('')
    contents(address).then(c => live && setFile({ entry: c.entry, name: c.entry.name, type: c.entry.type, bytes: c.bytes, sealed: c.entry.locked }), e => live && setError(message(e)))
    return () => { live = false }
  }, [address, cluster, again])
  const kind = file && !file.sealed ? kindOf(file.type, file.name) : null
  const url = useMemo(() => {
    if (!file || !kind) return ''
    const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
    const type = ['video', 'audio', 'image'].includes(kind) ? file.type : kind === 'document' && pdf ? 'application/pdf' : ''
    return type && URL.createObjectURL(new Blob([file.bytes as BlobPart], { type }))
  }, [file])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  const open = async () => {
    setBusy(true); setError('')
    try { const u = await unlock(file!.bytes, pass); setFile({ ...file!, name: cleanName(u.name), type: u.type, bytes: u.bytes, sealed: false }) } catch (e) { setError(message(e)) }
    setBusy(false)
  }
  const isText = kind === 'document' && !url && (file!.type.startsWith('text/') || /json/.test(file!.type) || /\.(txt|md|csv|json)$/i.test(file!.name))
  const e = file?.entry ?? item, owner = item?.job?.owner || r?.owner
  return (
    <div className="file wrap">
      <a className="back" href="#/library"><Icon n="back" s={18} />Library</a>
      <header className="head">
        <h1>{file?.name ?? item?.name ?? 'Opening file'}</h1>
        <div className="row"><button className="btn main" disabled={!file || file.sealed} onClick={() => download(file!.bytes, file!.name)}><Icon n="download" />Download</button><button className="btn" onClick={() => copy(linkTo(address), 'Link')}><Icon n="link" />Copy link</button></div>
      </header>
      <div className="split-view">
        <div className={`viewer v-${file?.sealed ? 'sealed' : kind ?? 'wait'}`}>
          {error && !file ? <div className="center"><p className="warn">{error}</p><button className="btn" onClick={() => setAgain(again + 1)}>Try again</button></div>
            : !file ? <div className="center reading"><Pieces total={r?.of || 1} have={r?.have || 0} fit /><p>{r?.of ? `${r.have.toLocaleString('en')} of ${r.of.toLocaleString('en')} pieces` : 'Looking up its transactions'}</p></div>
            : file.sealed ? <form className="center unlock" onSubmit={ev => { ev.preventDefault(); open() }}>
                <h2>This file is locked</h2>
                <input className="mono" type="password" placeholder="Password" aria-label="Password" value={pass} onChange={ev => setPass(ev.target.value)} autoComplete="off" />
                <button className="btn main" disabled={!pass || busy}>{busy ? 'Opening' : 'Unlock'}</button>
                {error && <p className="warn" role="alert">{error}</p>}
                {address === 'sample-locked' && <p>For this sample it is <button type="button" className="text mono" onClick={() => setPass(SAMPLE_PASSWORD)}>{SAMPLE_PASSWORD}</button></p>}
              </form>
            : kind === 'video' ? <video src={url} controls autoPlay muted loop playsInline />
            : kind === 'audio' ? <div className="center"><Icon n="audio" s={56} /><audio src={url} controls /></div>
            : kind === 'image' ? <img src={url} alt={file.name} />
            : kind === 'page' ? <iframe title={file.name} sandbox="allow-scripts allow-pointer-lock" srcDoc={CAGE + new TextDecoder().decode(file.bytes)} />
            : url ? <iframe title={file.name} src={url} />
            : isText ? <pre>{new TextDecoder().decode(file.bytes.slice(0, 500_000))}</pre>
            : <div className="center"><Icon n="other" s={56} /><p>This kind of file has no preview. Download it to open it.</p></div>}
        </div>
        <aside>
          <p className={`verdict ${file ? 'ok' : ''}`} role="status"><Icon n={file ? 'chain' : 'hash'} s={22} /><span><b>{file ? 'SHA-256 matches' : error ? 'Not checked' : 'Checking'}</b>{file && (sample ? 'A bundled sample, not on chain' : `Rebuilt from ${clusters[cluster].label}`)}</span></p>
          {kind === 'page' && <p className="dim">This page runs without network access. Never type a seed phrase into one.</p>}
          {e && <dl className="details">
            <div><dt>Kind</dt><dd>{kindNames[kindOf(file?.type ?? e.type, file?.name ?? e.name, file ? file.sealed : e.locked)]}</dd></div>
            <div><dt>Size</dt><dd>{size(e.size)}{e.gz ? `, ${size(e.body)} after packing` : ''}</dd></div>
            <div><dt>Pieces</dt><dd>{e.pieces.toLocaleString('en')}</dd></div>
            {!sample && <div><dt>Published</dt><dd>{date(e.time)}{e.slot ? `, slot ${e.slot.toLocaleString('en')}` : ''}</dd></div>}
            {!sample && <div><dt>Address</dt><dd className="mono"><Out href={explorer('address', address)}>{short(address, 8)}</Out><Copy text={address} what="Address" /></dd></div>}
            {owner && <div><dt>Published by</dt><dd className="mono"><Out href={explorer('address', owner)}>{short(owner, 8)}</Out><Copy text={owner} what="Wallet address" /></dd></div>}
            <div><dt>SHA-256</dt><dd className="mono hash">{e.hash}<Copy text={e.hash} what="Hash" /></dd></div>
          </dl>}
        </aside>
      </div>
      <Ledger rows={item?.job && !r?.rows.length ? rowsOf(item.job) : r?.rows ?? []} />
    </div>
  )
}
const ROW = 38
function Ledger({ rows }: { rows: ReturnType<typeof rowsOf> }) {
  const box = useRef<HTMLDivElement>(null), [top, setTop] = useState(0)
  if (!rows.length) return null
  const from = Math.max(0, Math.floor(top / ROW) - 5), to = Math.min(rows.length, from + 24), own = rows[0].local
  return (
    <section className="ledger">
      <h2>{own ? 'The pieces' : 'The transactions'}</h2>
      <div className="lr lh"><span>Slot</span><span>{own ? 'SHA-256 of the piece' : 'Signature'}</span><span>Carries</span><span className="num">Size</span></div>
      <div className="rows" ref={box} onScroll={e => setTop(e.currentTarget.scrollTop)} tabIndex={0} aria-label="What this file is made of">
        <div style={{ height: rows.length * ROW }}>
          {rows.slice(from, to).map((x, n) => (
            <div className="lr" key={from + n} style={{ top: (from + n) * ROW }}>
              <span className="mono">{own ? 'none' : x.slot?.toLocaleString('en') ?? ''}</span><span className="mono sig">{own ? x.sig : <Out href={explorer('tx', x.sig)}>{x.sig}</Out>}</span><span>{x.action}</span><span className="num">{x.size == null ? '' : size(x.size)}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
