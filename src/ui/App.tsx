import { useEffect, useRef, useState, type ReactNode } from 'react'
import { brand, clusters } from '../brand'
import { copy, get, go, linkTo, refresh, save, set, useApp, view, type Filter } from '../state'
import { kindNames, kindOf, short, size, type Kind } from '../lib/kinds'
import { local } from '../lib/store'
import { Icon, Logo } from './icons'
import { Copy, explorer, Out } from './bits'
import { Hero } from './Hero'
import { fetchAndSave, Table, useItems } from './Table'
import { Pane } from './Pane'
import { About, OpenAddress, Publish, Settings, Viewer, WalletDialog } from './Dialogs'
import { chapters, Docs, Why } from './Pages'

const toggleHero = () => { const v = !get().showHero; local.set('hero', v); set({ showHero: v }); go('library') }
const togglePane = () => { const v = !get().showPane; local.set('pane', v); set({ showPane: v }) }

function Menubar() {
  const [open, setOpen] = useState(''), ref = useRef<HTMLElement>(null)
  const { theme, showHero, showPane } = useApp(s => s)
  useEffect(() => { const f = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen('') }; const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(''); addEventListener('pointerdown', f); addEventListener('keydown', k); return () => { removeEventListener('pointerdown', f); removeEventListener('keydown', k) } }, [])
  const I = ({ f, children, on }: { f: () => void; children: string; on?: boolean }) => <button role={on === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={on} onClick={() => { setOpen(''); f() }}><span className="tick">{on && <Icon n="chain" s={13} />}</span>{children}</button>
  const M = ({ id, children }: { id: string; children: ReactNode }) => <div className="mb"><button aria-haspopup="menu" aria-expanded={open === id} onClick={() => setOpen(open === id ? '' : id)} onPointerEnter={() => open && setOpen(id)}>{id}</button>{open === id && <div className="menu" role="menu">{children}</div>}</div>
  return (
    <nav className="menubar" ref={ref} aria-label="Menu">
      {M({ id: 'File', children: <><I f={() => set({ dialog: 'publish' })}>Publish a file</I><I f={() => set({ dialog: 'address' })}>Open by address</I><hr /><I f={() => view(get().selected)}>Open selected</I><I f={() => copy(linkTo(get().selected), 'Link')}>Copy its link</I></> })}
      {M({ id: 'Options', children: <><I f={() => set({ dialog: 'settings' })}>Network and RPC</I><hr />{(['system', 'light', 'dark'] as const).map(t => <I key={t} on={theme === t} f={() => save('theme', t)}>{t === 'system' ? 'Follow the system' : t === 'light' ? 'Light' : 'Dark'}</I>)}<hr /><I on={showHero} f={toggleHero}>Opening film</I><I on={showPane} f={togglePane}>Details pane</I></> })}
      {M({ id: 'Help', children: <><I f={() => go('why')}>What it solves</I><I f={() => go('docs')}>Docs</I><I f={() => window.open('./reader.html', '_blank', 'noopener')}>Standalone reader</I><hr /><I f={() => set({ dialog: 'about' })}>{`About ${brand.name}`}</I></> })}
    </nav>
  )
}
function Top() {
  const { wallet, balance, cluster, net } = useApp(s => s)
  return (
    <header className="top">
      <button className="iconbtn only-small" aria-label="Library" onClick={() => set({ drawer: !get().drawer })}><Icon n="menu" s={20} /></button>
      <button className="brand" onClick={() => go('library')}><Logo /><span>{brand.name}</span></button>
      <Menubar />
      <button className={`net ${net.online}`} onClick={() => set({ dialog: 'settings' })} title="Network settings"><i />{clusters[cluster].label}<span className="mono">{net.slot ? net.slot.toLocaleString('en') : net.online === 'offline' ? 'offline' : ''}</span></button>
      <button className={`btn walletbtn ${wallet ? '' : 'main'}`} onClick={() => set({ dialog: 'wallet' })}>
        {wallet ? <>{wallet.icon ? <img src={wallet.icon} alt="" /> : <Icon n="wallet" />}<span className="mono">{short(wallet.address)}</span>{balance != null && <span className="bal">{(balance / 1e9).toFixed(3)} SOL</span>}</> : <><Icon n="wallet" /><span>Connect<span className="big"> wallet</span></span></>}
      </button>
    </header>
  )
}
function Side() {
  const { filter, folders, page, directory, drawer } = useApp(s => s)
  const all = useItems()
  const [naming, setNaming] = useState<string | null>(null)
  const same = (f: Filter) => page === 'library' && JSON.stringify(f) === JSON.stringify(filter)
  const pick = (f: Filter) => { set({ filter: f }); go('library') }
  const Row = ({ f, n, children, c }: { f: Filter; n: string; children: string; c: number }) => <button className="node" aria-current={same(f)} onClick={() => pick(f)}><Icon n={n} s={15} /><span>{children}</span><b>{c}</b></button>
  const kinds = all.reduce((m, i) => { const k = kindOf(i.type, i.name, i.locked); m[k] = (m[k] ?? 0) + 1; return m }, {} as Record<string, number>)
  return (
    <>
      {drawer && <div className="scrim" onClick={() => set({ drawer: false })} />}
      <aside className={`side ${drawer ? 'open' : ''}`}>
        <div className="tree">
          <h2>Library</h2>
          <Row f={{ by: 'all' }} n="all" c={all.length}>All files</Row>
          <Row f={{ by: 'chain' }} n="chain" c={all.filter(i => i.source === 'chain' && i.status === 'sealed').length}>On chain</Row>
          <Row f={{ by: 'writing' }} n="writing" c={all.filter(i => i.source === 'chain' && i.status === 'writing').length}>Writing</Row>
          <Row f={{ by: 'samples' }} n="sample" c={all.filter(i => i.source === 'sample').length}>Samples</Row>
          <h2>Kinds</h2>
          {(Object.keys(kindNames) as Kind[]).filter(k => kinds[k]).map(k => <Row key={k} f={{ by: 'kind', kind: k }} n={k === 'video' ? 'film' : k} c={kinds[k]}>{kindNames[k]}</Row>)}
          <h2>My folders<button className="iconbtn tiny" aria-label="New folder" onClick={() => setNaming('')}><Icon n="plus" s={13} /></button></h2>
          {folders.map(f => <div className="folder" key={f.id}><Row f={{ by: 'folder', id: f.id }} n="folder" c={f.files.length}>{f.name}</Row><button className="iconbtn tiny" aria-label={`Remove the folder ${f.name}`} onClick={() => { save('folders', folders.filter(g => g !== f)); if (same({ by: 'folder', id: f.id })) pick({ by: 'all' }) }}><Icon n="close" s={12} /></button></div>)}
          {naming !== null ? <form className="newfolder" onSubmit={e => { e.preventDefault(); if (naming.trim()) save('folders', [...folders, { id: crypto.randomUUID(), name: naming.trim().slice(0, 40), files: [] }]); setNaming(null) }}><input autoFocus aria-label="Folder name" placeholder="Folder name" value={naming} onChange={e => setNaming(e.target.value)} onBlur={() => !naming && setNaming(null)} /></form>
            : !folders.length && <p className="hint">Folders stay in this browser. Right-click a file to add it.</p>}
          <h2>About</h2>
          <button className="node" aria-current={page === 'why'} onClick={() => go('why')}><Icon n="help" s={15} /><span>What it solves</span></button>
          <button className="node" aria-current={page === 'docs'} onClick={() => go('docs')}><Icon n="book" s={15} /><span>Docs</span></button>
          {page === 'docs' && chapters.map(([id, t]) => <button className="node sub" key={id} onClick={() => go('docs', id)}><span>{t}</span></button>)}
        </div>
        <div className="side-end">
          {brand.token.mint && <p className="dir"><span>${brand.token.symbol}</span><Out href={brand.token.url || explorer('address', brand.token.mint)}><span className="mono">{short(brand.token.mint, 6)}</span></Out><Copy text={brand.token.mint} what="Token address" /></p>}
          <p className="dir"><span>Directory</span>{directory && <><Out href={explorer('address', directory)}><span className="mono">{short(directory, 5)}</span></Out><Copy text={directory} what="Directory address" /></>}</p>
          <button className="btn main" onClick={() => set({ dialog: 'publish', drawer: false })}><Icon n="publish" />Publish</button>
        </div>
      </aside>
    </>
  )
}
function Tools() {
  const { query, loading, selected, showPane } = useApp(s => s)
  const all = useItems(), i = all.find(x => x.address === selected)
  const T = ({ n, label, f, off }: { n: string; label: string; f: () => void; off?: boolean }) => <button className="iconbtn" title={label} aria-label={label} disabled={off} onClick={f}><Icon n={n} s={18} /></button>
  return (
    <div className="tools">
      <T n="publish" label="Publish a file" f={() => set({ dialog: 'publish' })} />
      <T n="hash" label="Open by address" f={() => set({ dialog: 'address' })} /><span className="sep" />
      <T n="open" label="Open" off={!i} f={() => view(selected)} /><T n="download" label="Download" off={!i} f={() => fetchAndSave(i!)} /><T n="link" label="Copy link" off={!i} f={() => copy(linkTo(selected), 'Link')} /><span className="sep" />
      <span className={loading ? 'spin' : ''}><T n="refresh" label="Read the directory again" f={() => refresh()} /></span>
      <label className="search"><Icon n="search" s={15} /><input type="search" placeholder="Search the library" aria-label="Search the library" value={query} onChange={e => set({ query: e.target.value })} /></label>
      <T n="pane" label={showPane ? 'Hide details' : 'Show details'} f={togglePane} />
    </div>
  )
}
function Status() {
  const { net, speed, cluster, jobs } = useApp(s => s)
  const busy = jobs.filter(j => j.state === 'writing').length
  return (
    <footer className="status">
      <span className={`dot ${net.online}`}>{net.online === 'live' ? `Live from ${clusters[cluster].label}` : net.online === 'polling' ? `Connected to ${clusters[cluster].label}` : net.online === 'offline' ? 'Solana cannot be reached' : 'Connecting'}</span>
      {busy > 0 && <span>{busy === 1 ? 'Writing 1 file' : `Writing ${busy} files`}</span>}
      <span className="push hide-s">{net.tps ? `${Math.round(net.tps).toLocaleString()} transactions per second` : ''}</span>
      <span className="mono hide-s">Slot {net.slot ? net.slot.toLocaleString('en') : '0'}</span>
      <span className="mono" title="Read from the network">↓ {size(speed.down)}/s</span><span className="mono" title="Sent to the network">↑ {size(speed.up)}/s</span>
    </footer>
  )
}
export function App() {
  const { page, dialog, showHero, showPane, toasts, theme } = useApp(s => s)
  const [drag, setDrag] = useState(false)
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  useEffect(() => {
    let n = 0
    const has = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const en = (e: DragEvent) => { if (has(e)) { n++; setDrag(true) } }, le = () => { if (--n <= 0) { n = 0; setDrag(false) } }, ov = (e: DragEvent) => { if (has(e)) e.preventDefault() }
    const dr = (e: DragEvent) => { n = 0; setDrag(false); const f = e.dataTransfer?.files[0]; if (f) { e.preventDefault(); if (!get().dialog) set({ droppedFile: f, dialog: 'publish' }) } }
    addEventListener('dragenter', en); addEventListener('dragleave', le); addEventListener('dragover', ov); addEventListener('drop', dr)
    return () => { removeEventListener('dragenter', en); removeEventListener('dragleave', le); removeEventListener('dragover', ov); removeEventListener('drop', dr) }
  }, [])
  const D = { publish: Publish, wallet: WalletDialog, settings: Settings, address: OpenAddress, about: About, viewer: Viewer }
  const Open = dialog && D[dialog]
  return (
    <div className="app">
      <Top />
      <Side />
      <main className="content">
        {page === 'library' ? <>{showHero && <Hero />}<Tools /><Table />{showPane && <Pane />}</> : <div className="page" key={page}>{page === 'why' ? <Why /> : <Docs />}</div>}
      </main>
      <Status />
      {Open && <Open />}
      {drag && !dialog && <div className="dropzone"><p><Icon n="publish" s={28} />Drop to publish</p></div>}
      <div className="toasts" role="status">{toasts.map(t => <p key={t.id} className={t.bad ? 'bad' : ''}>{t.text}</p>)}</div>
    </div>
  )
}
