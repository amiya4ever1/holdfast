import { useEffect, useRef, useState } from 'react'
import { clusters } from '../brand'
import { read, rowsOf, rpc, set, useApp } from '../state'
import { local } from '../lib/store'
import { date, kindNames, kindOf, short, size } from '../lib/kinds'
import { Icon } from './icons'
import { Copy, explorer, Out } from './bits'
import { useItems } from './Table'

const ROW = 26
function Ledger() {
  const all = useItems(), selected = useApp(s => s.selected), r = useApp(s => s.reading[s.selected])
  const i = all.find(x => x.address === selected)
  const box = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState(0), [h, setH] = useState(200)
  const writing = i?.job && i.job.state !== 'sealed'
  const rows = i?.job && !r?.rows.length ? rowsOf(i.job) : r?.rows ?? []
  useEffect(() => { const o = new ResizeObserver(() => setH(box.current?.clientHeight ?? 200)); o.observe(box.current!); return () => o.disconnect() }, [])
  // Follow the newest row while a file is coming in or going out.
  useEffect(() => { if (writing || (r && !r.done)) box.current?.scrollTo(0, 1e9) }, [rows.length])
  useEffect(() => { box.current?.scrollTo(0, 0) }, [selected])
  const from = Math.max(0, Math.floor(top / ROW) - 5), to = Math.min(rows.length, from + Math.ceil(h / ROW) + 12)
  return (
    <div className="ledger" ref={box} onScroll={e => setTop(e.currentTarget.scrollTop)} tabIndex={0} aria-label="Transactions of the selected file">
      <div className="lr lh"><span>Slot</span><span>{rows[0]?.local ? 'SHA-256 of the piece' : 'Signature'}</span><span>Action</span><span className="num">Size</span><span>Status</span></div>
      {r?.error && <div className="empty"><p>{r.error}</p><button className="btn small" onClick={() => read(selected).catch(() => {})}>Try again</button></div>}
      {!rows.length && !r?.error && <div className="empty">{!i ? <p>Select a file to see its transactions.</p> : r ? <p>Reading from Solana…</p> :
        <><p>{i.pieces.toLocaleString()} transactions hold this file.</p><button className="btn small" onClick={() => read(selected).catch(() => {})}>Read them</button></>}</div>}
      <div style={{ height: rows.length * ROW, position: 'relative' }}>
        {rows.slice(from, to).map((x, n) => (
          <div className="lr" key={from + n} style={{ top: (from + n) * ROW }}>
            <span className="mono dim">{x.local ? '' : x.slot ?? ''}</span>
            <span className="mono sig">{x.local ? x.sig : <Out href={explorer('tx', x.sig)}>{x.sig}</Out>}</span>
            <span>{x.action}</span><span className="num">{x.size == null ? '' : size(x.size)}</span>
            <span className={x.local ? 'dim' : 'okay'}>{x.local ? 'Local' : x.status}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
function Details() {
  const all = useItems(), selected = useApp(s => s.selected), r = useApp(s => s.reading[s.selected])
  const i = all.find(x => x.address === selected), owner = i?.job?.owner || r?.owner
  if (!i) return <div className="empty"><p>Select a file to see its details.</p></div>
  const chain = i.source === 'chain'
  return (
    <dl className="details">
      <div><dt>Name</dt><dd>{i.name}</dd></div>
      <div><dt>Kind</dt><dd>{kindNames[kindOf(i.type, i.name, i.locked)]}{i.locked ? '' : `, ${i.type}`}</dd></div>
      <div><dt>Size</dt><dd>{size(i.size)}{i.gz ? `, ${size(i.body)} after packing` : ''} in {i.pieces.toLocaleString()} pieces</dd></div>
      <div><dt>SHA-256</dt><dd className="mono">{i.hash}<Copy text={i.hash} what="Hash" /></dd></div>
      <div><dt>Address</dt><dd className="mono">{chain ? <><Out href={explorer('address', i.address)}>{i.address}</Out><Copy text={i.address} what="Address" /></> : 'None. Samples are bundled with this site.'}</dd></div>
      {chain && <div><dt>Published</dt><dd>{date(i.time)}{i.slot ? `, slot ${i.slot.toLocaleString()}` : ''}</dd></div>}
      {chain && i.openSig && <div><dt>First record</dt><dd className="mono"><Out href={explorer('tx', i.openSig)}>{short(i.openSig, 12)}</Out></dd></div>}
      {owner && <div><dt>Published by</dt><dd className="mono"><Out href={explorer('address', owner)}>{owner}</Out></dd></div>}
      {i.address === 'sample-locked' && <div><dt>Password</dt><dd className="mono">stone-and-kelp-42</dd></div>}
    </dl>
  )
}
/** Every bar is one slot, as this browser received it. Its height is the time since the slot before. */
function Tide() {
  const ref = useRef<HTMLCanvasElement>(null)
  const ticks = useApp(s => s.net.ticks), theme = useApp(s => s.theme)
  useEffect(() => {
    const c = ref.current!
    const draw = () => {
      const w = c.clientWidth, h = c.clientHeight, r = devicePixelRatio || 1; if (!w) return
      c.width = w * r; c.height = h * r
      const x = c.getContext('2d')!; x.scale(r, r)
      const st = getComputedStyle(c), v = (k: string) => st.getPropertyValue(k)
      const max = 1200, y = (ms: number) => h - 16 - Math.min(1, ms / max) * (h - 26), step = 8
      x.font = '10px "Martian Mono Variable", monospace'; x.fillStyle = v('--mute'); x.strokeStyle = v('--line')
      for (const ms of [400, 800]) { x.beginPath(); x.moveTo(44, y(ms) + .5); x.lineTo(w, y(ms) + .5); x.stroke(); x.fillText(ms + ' ms', 0, y(ms) + 3) }
      const n = Math.floor((w - 50) / step), list = ticks.slice(-n)
      list.forEach((t, i) => {
        const px = w - (list.length - i) * step
        x.fillStyle = i === list.length - 1 ? v('--coral') : t.ms > 800 ? v('--kelp') : v('--sea')
        x.fillRect(px, y(t.ms), step - 2, h - 16 - y(t.ms))
        if (t.slot % 20 === 0) { x.fillStyle = v('--mute'); x.fillText(String(t.slot).slice(-6), px, h - 3) }
      })
    }
    draw(); const o = new ResizeObserver(draw); o.observe(c); return () => o.disconnect()
  }, [ticks, theme])
  return <canvas ref={ref} className="tide" role="img" aria-label="Time between the latest Solana slots" />
}
function Network() {
  const net = useApp(s => s.net), cluster = useApp(s => s.cluster), directory = useApp(s => s.directory), entries = useApp(s => s.entries)
  const recent = net.ticks.slice(-40), avg = recent.length ? recent.reduce((n, t) => n + t.ms, 0) / recent.length : net.slotMs
  return (
    <div className="network">
      <dl className="facts">
        <div><dt>Slot</dt><dd>{net.slot ? net.slot.toLocaleString() : 'No answer'}</dd></div>
        <div><dt>Slot time</dt><dd>{avg ? `${Math.round(avg)} ms` : ''}</dd></div>
        <div><dt>Transactions per second</dt><dd>{net.tps ? Math.round(net.tps).toLocaleString() : ''}</dd></div>
        <div><dt>Epoch</dt><dd>{net.epoch ? `${net.epoch}, ${Math.floor(net.epochPct * 100)}% through` : ''}</dd></div>
        <div><dt>Files in this directory</dt><dd>{entries.length.toLocaleString()}</dd></div>
        <div><dt>RPC answer time</dt><dd>{rpc().latency ? `${rpc().latency} ms` : ''}</dd></div>
      </dl>
      <div className="tidebox">
        {net.ticks.length ? <Tide /> : <div className="empty"><p>{net.online === 'offline' ? 'Solana cannot be reached from here.' : 'Waiting for the next slots…'}</p></div>}
        <p className="dim">Time between slots on {clusters[cluster].label}, as they reach this browser. Directory: <Out href={explorer('address', directory)}><span className="mono">{short(directory, 6)}</span></Out></p>
      </div>
    </div>
  )
}
export function Pane() {
  const [tab, setTab] = useState<'ledger' | 'details' | 'network'>('ledger')
  const [height, setHeight] = useState(() => local.get('pane-h', 218))
  const drag = (e: React.PointerEvent) => {
    const y0 = e.clientY, h0 = height, el = e.currentTarget; el.setPointerCapture(e.pointerId)
    let h = h0
    const mv = (ev: PointerEvent) => setHeight(h = Math.max(110, Math.min(innerHeight * .6, h0 + y0 - ev.clientY)))
    const up = () => { el.removeEventListener('pointermove', mv as never); local.set('pane-h', h) }
    el.addEventListener('pointermove', mv as never); el.addEventListener('pointerup', up, { once: true })
  }
  return (
    <section className="pane" style={{ height }} aria-label="Details">
      <div className="grip" onPointerDown={drag} />
      <div className="tabs" role="tablist">
        {([['ledger', 'Transactions', 'chain'], ['details', 'Details', 'document'], ['network', 'Network', 'network']] as const).map(([id, label, n]) =>
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}><Icon n={n} s={14} />{label}</button>)}
        <button className="iconbtn end" aria-label="Hide this pane" onClick={() => { local.set('pane', false); set({ showPane: false }) }}><Icon n="down" /></button>
      </div>
      {tab === 'ledger' ? <Ledger /> : tab === 'details' ? <Details /> : <Network />}
    </section>
  )
}
