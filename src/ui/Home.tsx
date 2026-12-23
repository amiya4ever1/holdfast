import { useEffect, useRef, useState } from 'react'
import { brand, clusters } from '../brand'
import { keeps, set, useApp } from '../state'
import { hex, sha256 } from '../lib/codec'
import { size, sol, span } from '../lib/kinds'
import { Icon } from './icons'
import { Pieces } from './bits'
import { Card, useItems } from './Library'
import { usePlan } from './plan'
import { Story } from './Story'

/** Drop a file, get the real price. Nothing is sent anywhere. */
function Weigh() {
  const cluster = useApp(s => s.cluster)
  const [file, setFile] = useState<File | null>(null), [over, setOver] = useState(false)
  const pick = useRef<HTMLInputElement>(null)
  const { plan, price, seconds, error, max } = usePlan(file, file?.name ?? '')
  return (
    <section className="weigh wrap">
      <div className="intro"><h2>Weigh your own file</h2><p>Drop one here to see how many pieces it makes and what the trip costs right now. It stays on your device until you sign.</p></div>
      <div className={`scale-pad ${over ? 'over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) setFile(f) }}>
        <button className="pad" onClick={() => pick.current!.click()}>
          {file ? <><b>{file.name}</b><span>{size(file.size)}. Press to weigh another.</span></> : <><b>Drop a file, or press to choose</b><span>Any kind, up to {size(max)}</span></>}
        </button>
        <input ref={pick} type="file" hidden onChange={e => { const f = e.target.files?.[0]; if (f) setFile(f) }} />
        {file && !error && <div className="field-of"><Pieces total={plan?.pieces ?? 1} have={plan ? plan.pieces : 0} tone="write" fit /></div>}
        {error && <p className="warn">{error}</p>}
        {file && !error && <dl className="readout">
          <div><dt>Pieces</dt><dd>{plan ? plan.pieces.toLocaleString('en') : '…'}</dd></div>
          <div><dt>Network fees</dt><dd>{price ? sol(price.fees) : '…'}<small>{cluster === 'devnet' ? 'test SOL' : 'SOL'}</small></dd></div>
          <div><dt>Time to write</dt><dd>{plan ? span(seconds) : '…'}</dd></div>
        </dl>}
        {file && plan && <button className="btn main" onClick={() => set({ droppedFile: file, dialog: 'publish' })}>Publish this file</button>}
      </div>
    </section>
  )
}

/** Every wagon is one slot, as this browser received it. Its height is the time since the slot before. */
function Line() {
  const ref = useRef<HTMLCanvasElement>(null), ticks = useApp(s => s.net.ticks)
  useEffect(() => {
    const c = ref.current!
    const draw = () => {
      const w = c.clientWidth, h = c.clientHeight, r = Math.min(2, devicePixelRatio || 1); if (!w) return
      c.width = w * r; c.height = h * r
      const x = c.getContext('2d')!; x.scale(r, r)
      const st = getComputedStyle(c), v = (k: string) => st.getPropertyValue(k)
      const y = (ms: number) => h - 22 - Math.min(1, ms / 1200) * (h - 34), step = w < 600 ? 13 : 18
      x.font = '12px "Spline Sans Mono Variable", monospace'
      for (const ms of [400, 800]) { x.fillStyle = v('--line'); x.fillRect(56, Math.round(y(ms)), w, 1); x.fillStyle = v('--mute'); x.fillText(ms + ' ms', 0, y(ms) + 4) }
      const n = Math.floor((w - 62) / step), list = ticks.slice(-n)
      list.forEach((t, i) => {
        const px = w - (list.length - i) * step, top = y(t.ms)
        x.fillStyle = i === list.length - 1 ? v('--coral') : t.ms > 800 ? v('--peach') : v('--teal')
        x.fillRect(px, top, step - 3, h - 22 - top)
        x.fillStyle = 'rgba(0,0,0,.16)'; for (let k = 3; k < step - 4; k += 4) x.fillRect(px + k, top + 3, 1, Math.max(0, h - 28 - top))
        if (t.slot % 10 === 0 && px > 60 && px < w - 40) { x.fillStyle = v('--mute'); x.fillText(String(t.slot).slice(-4), px, h - 4) }
      })
    }
    draw(); const o = new ResizeObserver(draw); o.observe(c); return () => o.disconnect()
  }, [ticks])
  return <canvas ref={ref} className="line" role="img" aria-label="Time between the latest Solana slots" />
}
function Live() {
  const { net, cluster, entries, customRpc, relay } = useApp(s => s)
  const recent = net.ticks.slice(-40), avg = recent.length ? recent.reduce((n, t) => n + t.ms, 0) / recent.length : net.slotMs
  return (
    <section className="pulse wrap">
      <div className="intro"><h2>{clusters[cluster].label}, as it goes by</h2><p>Each wagon is a slot reaching your browser. The taller it is, the longer the wait for it.</p></div>
      {net.ticks.length ? <Line /> : <p className="quiet line">{net.online === 'offline' ? 'Solana cannot be reached from here.' : 'Waiting for the next slots…'}</p>}
      <dl className="readout">
        <div><dt>Slot</dt><dd>{net.slot ? net.slot.toLocaleString('en') : '…'}</dd></div>
        <div><dt>Between slots</dt><dd>{avg ? Math.round(avg) : '…'}<small>ms</small></dd></div>
        <div><dt>Transactions a second</dt><dd>{net.tps ? Math.round(net.tps).toLocaleString('en') : '…'}</dd></div>
        <div><dt>Epoch {net.epoch || ''}</dt><dd>{net.epoch ? Math.floor(net.epochPct * 100) : '…'}<small>% through</small></dd></div>
        {keeps({ customRpc, relay }, cluster) && <div><dt>Files in the directory</dt><dd>{entries.filter(e => e.status !== 'stopped').length.toLocaleString('en')}</dd></div>}
      </dl>
    </section>
  )
}
function Shelf() {
  const all = useItems()
  return (
    <section className="shelf wrap">
      <div className="intro"><h2>Open one</h2><p>Films, games, songs and letters open right here once their pieces check out. The samples come with the site and are not on chain.</p></div>
      <div className="yard">{all.slice(0, 4).map(i => <Card key={i.address} i={i} />)}</div>
      <a className="btn" href="#/library">See the whole library</a>
    </section>
  )
}

/** Three ways to keep a file. The reader switches machines off and sees which download goes on. */
function Outage() {
  const [server, setServer] = useState(true), [seeds, setSeeds] = useState([true, true, true]), [site, setSite] = useState(true)
  const [got, setGot] = useState([0, 0, 0])
  const live = seeds.filter(Boolean).length
  const rate = [server ? 1.1 : 0, live * 0.4, 0.9]
  const r = useRef(rate); r.current = rate
  useEffect(() => { const t = setInterval(() => setGot(g => g.map((v, i) => (v >= 118 ? 0 : v + r.current[i]))), 60); return () => clearInterval(t) }, [])
  const Bar = ({ i, stuck }: { i: number; stuck: string }) => { const p = Math.min(100, got[i]); return <><div className="bar"><i style={{ width: `${p}%` }} /></div><p>{rate[i] ? (p >= 100 ? 'Downloaded' : `Downloading ${Math.floor(p)}%`) : <b>Stuck at {Math.floor(p)}%. {stuck}</b>}</p></> }
  const Sw = ({ on, f, children }: { on: boolean; f: () => void; children: string }) => <button className="switch" role="switch" aria-checked={on} onClick={f}><i />{children}</button>
  const all = server || live || site
  return (
    <section className="outage">
      <div className="wrap" role="group" aria-label="A model of three downloads">
        <div className="intro"><h2>Now switch everything off</h2><p>A link lasts as long as someone pays for the server. A torrent lasts as long as someone seeds it. Try pulling the plug on each.</p></div>
        <div className="three">
          <div><h3>A link</h3><div><Sw on={server} f={() => setServer(!server)}>Server</Sw></div><Bar i={0} stuck="The server is gone." /></div>
          <div><h3>A torrent</h3><div>{seeds.map((s, i) => <Sw key={i} on={s} f={() => setSeeds(seeds.map((v, j) => (j === i ? !v : v)))}>{`Seeder ${i + 1}`}</Sw>)}</div><Bar i={1} stuck="Nobody is seeding." /></div>
          <div><h3>{brand.name}</h3><div><Sw on={site} f={() => setSite(!site)}>This website</Sw></div><Bar i={2} stuck="" />{!site && <p>The standalone reader still rebuilds it, from any Solana RPC that keeps history.</p>}</div>
        </div>
        <p className="row"><button className="btn dark" onClick={() => { const v = !all; setServer(v); setSeeds([v, v, v]); setSite(v) }}>{all ? 'Switch everything off' : 'Switch it all back on'}</button><span>A model, not live downloads.</span></p>
      </div>
    </section>
  )
}
/** Real hashing: change a letter and watch the check fail. */
function Tamper() {
  const first = 'Paid in full on 4 March. Signed, the freight office.'
  const [text, setText] = useState(first), [want, setWant] = useState(''), [got, setGot] = useState('')
  useEffect(() => { sha256(new TextEncoder().encode(first)).then(h => setWant(hex(h))) }, [])
  useEffect(() => { sha256(new TextEncoder().encode(text)).then(h => setGot(hex(h))) }, [text])
  const ok = want === got
  return (
    <section className="tamper wrap">
      <div className="intro"><h2>Change one letter</h2><p>Every file’s SHA-256 goes on chain before its first piece. Edit this one and see what your browser would do with it.</p></div>
      <div className={`letter ${ok ? '' : 'broken'}`}>
        <input aria-label="The file. Change anything in it." value={text} onChange={e => setText(e.target.value)} spellCheck={false} />
        <div className="hashes mono"><span>Written on chain</span><code>{want.slice(0, 32)}</code><span>What arrived</span><code>{[...got.slice(0, 32)].map((c, i) => <b key={i} className={c === want[i] ? '' : 'diff'}>{c}</b>)}</code></div>
        <p role="status"><Icon n={ok ? 'chain' : 'close'} s={20} />{ok ? 'Same file. It opens.' : 'Not the same file. It stays shut.'}</p>
      </div>
    </section>
  )
}
function Asked() {
  return (
    <section className="asked wrap">
      <h2>Before you load</h2>
      <dl>
        <div><dt>Can I take a file back?</dt><dd>No. Once written it stays, and everyone can read it. Lock it with a password if only some people should.</dd></div>
        <div><dt>What is it bad at?</dt><dd>Size. A two-hour film would take millions of transactions. Pictures, songs, games, documents and builds are a better load.</dd></div>
        <div><dt>What do I sign?</dt><dd>One transaction that pays the network fees for your file. The rest is signed by a temporary key, and unspent SOL comes back when the file is sealed.</dd></div>
        <div><dt>Is there a fee on top?</dt><dd>No. You pay Solana’s own fees and nothing to this site.</dd></div>
      </dl>
      <a className="btn" href="#/docs">Read the docs</a>
    </section>
  )
}
/** Mainnet files need one thing the public endpoint lacks. Said plainly, where people would look for it. */
export const Notice = () => {
  const s = useApp(x => x)
  if (keeps(s, s.cluster)) return null
  return <div className="notice"><p><b>Publishing on Mainnet is not switched on here yet.</b> Slots, prices, wallets and balances are live from Mainnet. Files also need an RPC that keeps old transactions, and the public one in use does not promise that.</p>
    <div className="row"><button className="btn" onClick={() => set({ dialog: 'settings' })}>Use my own RPC</button></div></div>
}
export function Home() {
  return <><Story /><Weigh /><Live /><Shelf /><Outage /><Tamper /><Asked /></>
}
