import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { clusters } from '../brand'
import { contents, copy, download, get, giveUp, items, linkTo, message, pause, read, refresh, resume, save, set, toast, useApp, view, type Item } from '../state'
import { date, kindOf, size, span } from '../lib/kinds'
import { local } from '../lib/store'
import { Icon } from './icons'
import { Pieces } from './bits'

type Sort = 'name' | 'size' | 'pieces' | 'time'
const kind = (i: Item) => kindOf(i.type, i.name, i.locked)
export async function fetchAndSave(i: Item) {
  if (i.locked) return view(i.address)
  try { const c = await contents(i.address); download(c.bytes, i.name) } catch (e) { toast(message(e), true) }
}
export const useItems = () => {
  const s = useApp(x => x)
  return useMemo(() => items(s), [s.entries, s.samples, s.jobs, s.hiddenHere, s.cluster])
}

function State({ i }: { i: Item }) {
  const r = useApp(s => s.reading[i.address])
  const j = i.job
  if (j && (j.state === 'writing' || j.state === 'paused' || j.state === 'funding')) {
    const n = Object.keys(j.done).length, left = (j.pieces - n) * 0.29
    return <div className="state writing"><Pieces total={j.pieces} have={k => !!j.done[k]} tone="write" cell={12} gap={1} />
      <span>{j.state === 'paused' ? `Paused at ${Math.floor(n / j.pieces * 100)}%` : n === j.pieces ? 'Sealing' : `Writing ${Math.floor(n / j.pieces * 100)}%, ${span(left)} left`}</span></div>
  }
  if (r && !r.done && !r.error && r.of) return <div className="state"><Pieces total={r.of} have={r.have} cell={12} gap={1} /><span>Reading {Math.floor(r.have / r.of * 100)}%</span></div>
  if (i.source === 'sample') return <div className="state quiet"><i /><span>Sample, not on chain</span></div>
  if (i.status === 'writing') return <div className="state quiet"><i /><span>Unfinished</span></div>
  return <div className="state good"><i /><span>On chain</span></div>
}

export function Table() {
  const all = useItems()
  const { filter, query, folders, selected, loading, listError, cluster, net } = useApp(s => s)
  const [sort, setSort] = useState<{ by: Sort; up: boolean }>({ by: 'time', up: false })
  const [menu, setMenu] = useState<{ x: number; y: number; i: Item } | null>(null)
  const box = useRef<HTMLDivElement>(null)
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
    if (sort.by !== 'time' || sort.up) l.sort((a, b) => (sort.by === 'name' ? a.name.localeCompare(b.name) : (a[sort.by] ?? 0) - (b[sort.by] ?? 0)) * (sort.up ? 1 : -1))
    return l
  }, [all, filter, query, folders, sort])
  const groups = [
    { id: 'chain', title: `On ${clusters[cluster].label}`, list: shown.filter(i => i.source === 'chain') },
    { id: 'sample', title: 'Samples', list: shown.filter(i => i.source === 'sample') },
  ]
  const flat = groups.flatMap(g => g.list)

  // Selecting a file reads its transactions, unless there are very many.
  useEffect(() => {
    const i = flat.find(x => x.address === selected)
    if (!i || i.pieces > 1500 || (i.source === 'chain' && i.status !== 'sealed') || get().reading[selected]?.done) return
    const t = setTimeout(() => read(selected).catch(() => {}), 350)
    return () => clearTimeout(t)
  }, [selected, flat.length])
  useEffect(() => { if (!menu) return; const off = () => setMenu(null); addEventListener('click', off); addEventListener('resize', off); addEventListener('keydown', off); return () => { removeEventListener('click', off); removeEventListener('resize', off); removeEventListener('keydown', off) } }, [menu])

  const keys = (e: KeyboardEvent) => {
    const at = flat.findIndex(i => i.address === selected)
    const to = e.key === 'ArrowDown' ? Math.min(flat.length - 1, at + 1) : e.key === 'ArrowUp' ? Math.max(0, at - 1) : e.key === 'Home' ? 0 : e.key === 'End' ? flat.length - 1 : -1
    if (to >= 0 && flat[to]) { e.preventDefault(); set({ selected: flat[to].address }); box.current?.querySelector(`[data-a="${flat[to].address}"]`)?.scrollIntoView({ block: 'nearest' }) }
    if (e.key === 'Enter' && flat[at]) view(flat[at].address)
  }
  const context = (e: MouseEvent, i: Item) => { e.preventDefault(); set({ selected: i.address }); setMenu({ x: Math.min(e.clientX, innerWidth - 230), y: Math.min(e.clientY, innerHeight - 300), i }) }
  const Th = ({ by, children, c }: { by: Sort; children: string; c: string }) => (
    <button role="columnheader" className={c} aria-sort={sort.by === by ? (sort.up ? 'ascending' : 'descending') : 'none'} onClick={() => setSort(s => ({ by, up: s.by === by ? !s.up : by === 'name' }))}>
      {children}{sort.by === by && <span className={`arrow ${sort.up ? 'up' : ''}`}><Icon n="down" s={11} /></span>}</button>
  )
  return (
    <div className="table" role="grid" aria-label="Library" tabIndex={0} ref={box} onKeyDown={keys}>
      <div className="tr th" role="row"><Th by="name" c="c-name">Name</Th><Th by="size" c="c-size num">Size</Th><span role="columnheader" className="c-state">State</span><Th by="pieces" c="c-pieces num">Pieces</Th><Th by="time" c="c-time">Published</Th><span className="c-act" /></div>
      {groups.map(g => {
        const quietGroup = g.id === 'sample' ? !g.list.length : filter.by === 'samples'
        if (quietGroup) return null
        return <div role="rowgroup" key={g.id}>
          <div className="group"><span>{g.title}</span><b>{g.list.length}</b></div>
          {g.id === 'chain' && !g.list.length && <div className="empty">
            {loading && net.online !== 'offline' ? <p>Reading the directory from Solana…</p>
              : listError || loading ? <><p>{listError || 'Could not reach the Solana RPC.'}</p><button className="btn small" onClick={() => refresh()}>Try again</button><button className="btn small" onClick={() => set({ dialog: 'settings' })}>Network settings</button></>
              : filter.by === 'all' && !query ? <><p>Nothing has been published to this directory yet. Yours would be the first.</p><button className="btn small" onClick={() => set({ dialog: 'publish' })}>Publish a file</button></>
              : <p>No files here match.</p>}
          </div>}
          {g.list.map(i => (
            <div key={i.address} data-a={i.address} role="row" aria-selected={selected === i.address} className={`tr ${selected === i.address ? 'on' : ''}`}
              onClick={() => set({ selected: i.address })} onDoubleClick={() => view(i.address)} onContextMenu={e => context(e, i)}>
              <span className="c-name" role="gridcell"><Icon n={kind(i) === 'video' ? 'film' : kind(i)} /><span className="fname">{i.name}</span></span>
              <span className="c-size num" role="gridcell">{size(i.size)}</span>
              <span className="c-state" role="gridcell"><State i={i} /></span>
              <span className="c-pieces num" role="gridcell">{i.pieces.toLocaleString()}</span>
              <span className="c-time" role="gridcell">{i.source === 'sample' ? '' : date(i.time)}</span>
              <span className="c-act" role="gridcell">
                {i.job?.state === 'paused' ? <button className="btn small" onClick={e => { e.stopPropagation(); resume(i.job!) }}>Resume</button>
                  : i.job?.state === 'writing' ? <button className="btn small" onClick={e => { e.stopPropagation(); pause(i.job!) }}>Pause</button>
                  : <button className="btn small" onClick={e => { e.stopPropagation(); view(i.address) }}>Open</button>}
              </span>
            </div>
          ))}
        </div>
      })}
      {menu && <Menu {...menu} />}
    </div>
  )
}

function Menu({ x, y, i }: { x: number; y: number; i: Item }) {
  const folders = useApp(s => s.folders), filter = useApp(s => s.filter)
  const inFolder = filter.by === 'folder' && folders.find(f => f.id === filter.id)
  const B = ({ n, children, f }: { n: string; children: string; f: () => void }) => <button role="menuitem" onClick={f}><Icon n={n} />{children}</button>
  return (
    <div className="menu ctx" role="menu" style={{ left: x, top: y }}>
      <B n="open" f={() => view(i.address)}>Open</B>
      <B n="download" f={() => fetchAndSave(i)}>Download</B>
      <B n="link" f={() => copy(linkTo(i.address), 'Link')}>Copy link</B>
      {i.source === 'chain' && <B n="copy" f={() => copy(i.address, 'Address')}>Copy address</B>}
      <hr />
      {folders.filter(f => !f.files.includes(i.address)).slice(0, 6).map(f => <B key={f.id} n="folder" f={() => save('folders', folders.map(g => g === f ? { ...g, files: [...g.files, i.address] } : g))}>{`Add to ${f.name}`}</B>)}
      {inFolder && inFolder.files.includes(i.address) && <B n="folder" f={() => save('folders', folders.map(g => g === inFolder ? { ...g, files: g.files.filter(a => a !== i.address) } : g))}>{`Remove from ${inFolder.name}`}</B>}
      {!folders.length && <B n="plus" f={() => save('folders', [{ id: crypto.randomUUID(), name: 'My folder', files: [i.address] }])}>Put in a new folder</B>}
      {i.source === 'chain' && !i.job && <B n="hide" f={() => { const h = [...get().hiddenHere, i.address]; local.set('hidden', h); set({ hiddenHere: h }); toast('Hidden on this device. Options brings it back.') }}>Hide on this device</B>}
      {i.job && i.job.state !== 'sealed' && <B n="trash" f={() => giveUp(i.job!)}>Stop and take back the rest</B>}
    </div>
  )
}
