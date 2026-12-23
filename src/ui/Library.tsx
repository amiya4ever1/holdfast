import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import { ASK_ABOVE, clusters } from '../brand'
import { contents, copy, download, get, giveUp, items, keeps, linkTo, message, pause, refresh, resume, rpc, saveFolders, set, toast, useApp, view, type Filter, type Item } from '../state'
import { date, kindNames, kindOf, size, span, type Kind } from '../lib/kinds'
import { local } from '../lib/store'
import { has } from '../lib/writer'
import { Icon } from './icons'
import { Pieces } from './bits'
import { Notice } from './Home'

export const kind = (i: Item) => kindOf(i.type, i.name, i.locked)
export async function fetchAndSave(i: Item) {
  if (i.locked || i.pieces * 744 > ASK_ABOVE) return view(i.address)
  try { const c = await contents(i.address); download(c.file, i.name) } catch (e) { toast(message(e), true) }
}
export const useItems = () => {
  const s = useApp(x => x)
  return useMemo(() => items(s), [s.entries, s.samples, s.jobs, s.hiddenHere, s.cluster])
}
const one: Record<Kind, string> = { video: 'Video', audio: 'Audio', image: 'Image', page: 'Page', document: 'Document', archive: 'Archive', locked: 'Locked', other: 'File' }

function State({ i }: { i: Item }) {
  const r = useApp(s => s.reading[i.address]), j = i.job
  if (j && (j.state === 'writing' || j.state === 'paused' || j.state === 'funding')) {
    const n = j.count, pct = Math.floor(n / j.pieces * 100)
    return <div className="state writing"><Pieces total={j.pieces} have={k => has(j, k)} tone="write" cell={10} gap={1} />
      <span>{j.state === 'paused' ? `Paused at ${pct}%` : n === j.pieces ? 'Sealing' : `Writing ${pct}%, ${span((j.pieces - n) * rpc(j.cluster).pace)} left`}</span></div>
  }
  if (r && !r.done && !r.error && r.of) return <div className="state"><Pieces total={r.of} have={r.have} cell={10} gap={1} /><span>Reading {Math.floor(r.have / r.of * 100)}%</span></div>
  return <div className="state">{i.source === 'sample' ? 'Sample, not on chain' : i.status === 'writing' ? 'Unfinished' : `On chain, ${date(i.time)}`}</div>
}
/** A file, as the container it travels in. */
export function Card({ i }: { i: Item }) {
  const [menu, setMenu] = useState(false)
  const k = kind(i), j = i.job, stop = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation() }
  useEffect(() => { if (!menu) return; const off = () => setMenu(false), key = (e: KeyboardEvent) => e.key === 'Escape' && off(); addEventListener('click', off); addEventListener('keydown', key); return () => { removeEventListener('click', off); removeEventListener('keydown', key) } }, [menu])
  return (
    <article className={`box k-${k}`} data-a={i.address} onContextMenu={e => { stop(e); setMenu(true) }}>
      <a href={linkTo(i.address).replace(/^[^#]*/, '')} aria-label={`Open ${i.name}`}>
        <span className="what"><Icon n={k === 'video' ? 'film' : k} s={18} />{one[k]}</span>
        <h3>{i.name.replace(/\.[a-z0-9]{1,5}$/i, '')}</h3>
        <span className="facts">{size(i.size)}<i />{i.pieces.toLocaleString('en')} {i.pieces === 1 ? 'piece' : 'pieces'}</span>
      </a>
      <footer>
        <State i={i} />
        {j?.state === 'paused' && <button className="btn small" onClick={() => resume(j)}>Resume</button>}
        {j?.state === 'writing' && <button className="btn small" onClick={() => pause(j)}>Pause</button>}
        <button className="iconbtn" aria-label={`More for ${i.name}`} aria-expanded={menu} onClick={e => { e.stopPropagation(); setMenu(!menu) }}><Icon n="more" s={18} /></button>
      </footer>
      {menu && <Menu i={i} />}
    </article>
  )
}
function Menu({ i }: { i: Item }) {
  const folders = useApp(s => s.folders), filter = useApp(s => s.filter)
  const inFolder = filter.by === 'folder' && folders.find(f => f.id === filter.id)
  const B = ({ n, children, f }: { n: string; children: string; f: () => void }) => <button role="menuitem" onClick={f}><Icon n={n} />{children}</button>
  return (
    <div className="menu" role="menu">
      <B n="open" f={() => view(i.address)}>Open</B>
      <B n="download" f={() => fetchAndSave(i)}>Download</B>
      <B n="link" f={() => copy(linkTo(i.address), 'Link')}>Copy link</B>
      {i.source === 'chain' && <B n="copy" f={() => copy(i.address, 'Address')}>Copy address</B>}
      {folders.filter(f => !f.files.includes(i.address)).slice(0, 6).map(f => <B key={f.id} n="folder" f={() => saveFolders(folders.map(g => g === f ? { ...g, files: [...g.files, i.address] } : g))}>{`Add to ${f.name}`}</B>)}
      {inFolder && inFolder.files.includes(i.address) && <B n="folder" f={() => saveFolders(folders.map(g => g === inFolder ? { ...g, files: g.files.filter(a => a !== i.address) } : g))}>{`Remove from ${inFolder.name}`}</B>}
      {!folders.length && <B n="plus" f={() => saveFolders([{ id: crypto.randomUUID(), name: 'My folder', files: [i.address] }])}>Put in a new folder</B>}
      {i.source === 'chain' && !i.job && <B n="hide" f={() => { const h = [...get().hiddenHere, i.address]; local.set('hidden', h); set({ hiddenHere: h }); toast('Hidden on this device. The network settings bring it back.') }}>Hide on this device</B>}
      {i.job && i.job.state !== 'sealed' && <B n="trash" f={() => giveUp(i.job!)}>Stop and take back the rest</B>}
    </div>
  )
}
type Sort = 'time' | 'name' | 'size'
export function Library() {
  const all = useItems()
  const { filter, query, folders, loading, listError, cluster, net, customRpc, relay } = useApp(s => s), kept = keeps({ customRpc, relay }, cluster)
  const [sort, setSort] = useState<Sort>('time'), [limit, setLimit] = useState(48), [naming, setNaming] = useState<string | null>(null)
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const l = all.filter(i => {
      if (q && !i.name.toLowerCase().includes(q) && i.address !== query.trim()) return false
      if (filter.by === 'writing') return i.source === 'chain' && i.status === 'writing'
      if (filter.by === 'chain') return i.source === 'chain' && i.status === 'sealed'
      if (filter.by === 'samples') return i.source === 'sample'
      if (filter.by === 'kind') return kind(i) === filter.kind
      if (filter.by === 'folder') return !!folders.find(f => f.id === filter.id)?.files.includes(i.address)
      return true
    })
    return sort === 'time' ? l : [...l].sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : b.size - a.size)
  }, [all, filter, query, folders, sort])
  const chain = shown.filter(i => i.source === 'chain'), bundled = shown.filter(i => i.source === 'sample')
  const kinds = new Set(all.map(kind)), writing = all.some(i => i.source === 'chain' && i.status === 'writing')
  const same = (f: Filter) => JSON.stringify(f) === JSON.stringify(filter)
  const Chip = ({ f, children }: { f: Filter; children: string }) => <button className="chip" aria-pressed={same(f)} onClick={() => { set({ filter: same(f) ? { by: 'all' } : f }); setLimit(48) }}>{children}</button>
  return (
    <div className="library wrap">
      <header className="head">
        <h1>Library</h1>
        <div className="row"><button className="btn main" onClick={() => set({ dialog: 'publish' })}>Publish a file</button><button className="btn" onClick={() => set({ dialog: 'address' })}>Open by address</button></div>
      </header>
      <div className="tools">
        <label className="search"><Icon n="search" s={18} /><input type="search" placeholder="Search by name or address" aria-label="Search the library" value={query} onChange={e => set({ query: e.target.value })} /></label>
        <label className="sort">Sort by <select value={sort} onChange={e => setSort(e.target.value as Sort)}><option value="time">Newest</option><option value="name">Name</option><option value="size">Size</option></select></label>
        <button className={`iconbtn ${loading ? 'spin' : ''}`} aria-label="Read the directory again" title="Read the directory again" onClick={() => refresh()}><Icon n="refresh" s={20} /></button>
      </div>
      <div className="chips">
        <Chip f={{ by: 'all' }}>All</Chip><Chip f={{ by: 'chain' }}>On chain</Chip>{writing && <Chip f={{ by: 'writing' }}>Writing</Chip>}<Chip f={{ by: 'samples' }}>Samples</Chip><i />
        {(Object.keys(kindNames) as Kind[]).filter(k => kinds.has(k)).map(k => <Chip key={k} f={{ by: 'kind', kind: k }}>{kindNames[k]}</Chip>)}<i />
        {folders.map(f => <span className="chipset" key={f.id}><Chip f={{ by: 'folder', id: f.id }}>{f.name}</Chip>{same({ by: 'folder', id: f.id }) && <button className="iconbtn tiny" aria-label={`Remove the folder ${f.name}`} onClick={() => { saveFolders(folders.filter(g => g !== f)); set({ filter: { by: 'all' } }) }}><Icon n="trash" s={15} /></button>}</span>)}
        {naming !== null ? <form onSubmit={e => { e.preventDefault(); if (naming.trim()) saveFolders([...folders, { id: crypto.randomUUID(), name: naming.trim().slice(0, 40), files: [] }]); setNaming(null) }}><input autoFocus aria-label="Folder name" placeholder="Folder name" value={naming} onChange={e => setNaming(e.target.value)} onBlur={() => !naming && setNaming(null)} /></form>
          : <button className="chip add" onClick={() => setNaming('')}><Icon n="plus" s={14} />Folder</button>}
      </div>
      {filter.by !== 'samples' && <section>
        <h2>On {clusters[cluster].label}{chain.length > 0 && <small>{chain.length.toLocaleString('en')}</small>}</h2>
        {chain.length ? <><div className="yard">{chain.slice(0, limit).map(i => <Card key={i.address} i={i} />)}</div>{chain.length > limit && <button className="btn" onClick={() => setLimit(limit + 48)}>Show more</button>}</>
          : <><Notice /><div className="quiet">{loading && net.online !== 'offline' ? <p>Reading the directory from Solana…</p>
            : listError || loading ? <><p>{listError || 'Could not reach the Solana RPC.'}</p><button className="btn" onClick={() => refresh()}>Try again</button><button className="btn" onClick={() => set({ dialog: 'settings' })}>Network settings</button></>
            : !kept ? null : filter.by === 'all' && !query ? <p>No files found in this directory yet.</p> : <p>No files here match.</p>}</div></>}
      </section>}
      {bundled.length > 0 && <section><h2>Samples<small>Bundled with the site, not on chain</small></h2><div className="yard">{bundled.map(i => <Card key={i.address} i={i} />)}</div></section>}
    </div>
  )
}
