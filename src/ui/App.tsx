import { useEffect, useState } from 'react'
import { brand, clusters } from '../brand'
import { get, go, set, useApp } from '../state'
import { short } from '../lib/kinds'
import { Icon, Logo } from './icons'
import { Copy, explorer, Out } from './bits'
import { Home } from './Home'
import { Library } from './Library'
import { FilePage } from './FilePage'
import { Docs } from './Docs'
import { OpenAddress, Publish, Settings, WalletDialog } from './Dialogs'

function Top() {
  const { wallet, balance, cluster, net, page } = useApp(s => s)
  const [open, setOpen] = useState(false), [solid, setSolid] = useState(false)
  useEffect(() => { const f = () => setSolid(scrollY > 40); f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f) }, [])
  useEffect(() => { if (!open) return; const f = () => setOpen(false), k = (e: KeyboardEvent) => e.key === 'Escape' && f(); addEventListener('click', f); addEventListener('keydown', k); return () => { removeEventListener('click', f); removeEventListener('keydown', k) } }, [open])
  return (
    <header className={`top ${solid || page !== 'home' || open ? 'solid' : ''}`}>
      <button className="brand" onClick={() => { go('home'); scrollTo({ top: 0 }) }}><Logo /><span>{brand.name}</span></button>
      <nav className={open ? 'open' : ''} aria-label="Pages">
        <a href="#/library" aria-current={page === 'library' || page === 'file' ? 'page' : undefined}>Library</a>
        <a href="#/docs" aria-current={page === 'docs' ? 'page' : undefined}>Docs</a>
        <button onClick={() => set({ dialog: 'publish' })}>Publish</button>
        {brand.links.x && <a className="xlink" href={brand.links.x} target="_blank" rel="noopener noreferrer" aria-label={`${brand.name} on X`}><Icon n="x" s={18} /></a>}
      </nav>
      <button className={`net ${net.online}`} onClick={() => set({ dialog: 'settings' })} title="Network settings">
        <i /><b>{clusters[cluster].label}</b><span className="mono">{net.slot ? net.slot.toLocaleString('en') : net.online === 'offline' ? 'offline' : ''}</span></button>
      <button className={`btn walletbtn ${wallet ? '' : 'main'}`} onClick={() => set({ dialog: 'wallet' })}>
        {wallet ? <>{wallet.icon ? <img src={wallet.icon} alt="" /> : <Icon n="wallet" />}<span className="mono">{short(wallet.address)}</span>{balance != null && <span className="bal">{(balance / 1e9).toFixed(3)} SOL</span>}</> : <span>Connect<span className="big"> wallet</span></span>}
      </button>
      <button className="iconbtn burger" aria-label="Menu" aria-expanded={open} onClick={e => { e.stopPropagation(); setOpen(!open) }}><Icon n={open ? 'close' : 'menu'} s={22} /></button>
    </header>
  )
}
const linkNames: Record<string, string> = { x: `X @${brand.links.x.split('/').pop()}`, telegram: 'Telegram', github: 'GitHub' }
function Foot() {
  const { directory, page } = useApp(s => s)
  const links = Object.entries(brand.links).filter(([k, v]) => v && k !== 'reportEmail')
  return (
    <footer className={`foot at-${page}`}>
      <div className="wrap">
        <div><Logo s={40} /><p className="fname">{brand.name}</p><p>{brand.tagline}. No server holds them and no account owns them.</p></div>
        <div><a href="#/library">Library</a><a href="#/docs">Docs</a><a href="./reader.html" target="_blank" rel="noopener">Standalone reader</a>
          {links.map(([k, v]) => <Out key={k} href={v}>{linkNames[k]}</Out>)}{brand.links.reportEmail && <a href={`mailto:${brand.links.reportEmail}`}>Report a file</a>}</div>
        <div>
          <p>Directory address {directory && <><br /><Out href={explorer('address', directory)}><span className="mono">{short(directory, 7)}</span></Out><Copy text={directory} what="Directory address" /></>}</p>
          {brand.token.mint && <p>${brand.token.symbol}<br /><Out href={brand.token.url || explorer('address', brand.token.mint)}><span className="mono">{short(brand.token.mint, 7)}</span></Out><Copy text={brand.token.mint} what="Token address" /></p>}
          <p>This software is young and has not been audited. What you publish is public and permanent.</p>
        </div>
      </div>
    </footer>
  )
}
/** Files being written stay in sight on every page. */
function Working() {
  const { jobs, cluster } = useApp(s => s)
  const j = jobs.find(j => j.state === 'writing' && j.cluster === cluster)
  if (!j) return null
  const n = j.count
  return <button className="working" onClick={() => go('library')}><span>Writing {j.name}</span><i><b style={{ width: `${n / j.pieces * 100}%` }} /></i><span className="mono">{n.toLocaleString('en')}/{j.pieces.toLocaleString('en')}</span></button>
}
export function App() {
  const { page, dialog, toasts } = useApp(s => s)
  const [drag, setDrag] = useState(false)
  useEffect(() => {
    let n = 0
    const has = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const en = (e: DragEvent) => { if (has(e)) { n++; setDrag(true) } }, le = () => { if (--n <= 0) { n = 0; setDrag(false) } }, ov = (e: DragEvent) => { if (has(e)) e.preventDefault() }
    const dr = (e: DragEvent) => { n = 0; setDrag(false); const f = e.dataTransfer?.files[0]; if (f) { e.preventDefault(); if (!get().dialog) set({ droppedFile: f, dialog: 'publish' }) } }
    addEventListener('dragenter', en); addEventListener('dragleave', le); addEventListener('dragover', ov); addEventListener('drop', dr)
    return () => { removeEventListener('dragenter', en); removeEventListener('dragleave', le); removeEventListener('dragover', ov); removeEventListener('drop', dr) }
  }, [])
  const D = { publish: Publish, wallet: WalletDialog, settings: Settings, address: OpenAddress }
  const Open = dialog && D[dialog]
  return (
    <>
      <Top />
      <main key={page}>{page === 'home' ? <Home /> : page === 'library' ? <Library /> : page === 'file' ? <FilePage /> : <Docs />}</main>
      <Foot />
      <Working />
      {Open && <Open />}
      {drag && !dialog && <div className="dropzone"><p>Drop it to load it</p></div>}
      <div className="toasts" role="status">{toasts.map(t => <p key={t.id} className={t.bad ? 'bad' : ''}>{t.text}</p>)}</div>
    </>
  )
}
