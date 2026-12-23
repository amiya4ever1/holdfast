import { useEffect, useRef, useState } from 'react'
import { brand } from '../brand'
import { go, rpc, set, useApp } from '../state'
import { hex, ROUNDS, sha256 } from '../lib/codec'
import { PIECE, piecesOf } from '../lib/protocol'
import { quote } from '../lib/writer'
import { size, sol, span } from '../lib/kinds'
import { short } from '../lib/kinds'
import { Icon } from './icons'
import { explorer, Out } from './bits'

// ------------------------------------------------------------------ why

/** Three ways to keep a file. The reader switches machines off and sees which download goes on. */
function Outage() {
  const [server, setServer] = useState(true), [seeds, setSeeds] = useState([true, true, true]), [site, setSite] = useState(true)
  const [got, setGot] = useState([0, 0, 0])
  const live = seeds.filter(Boolean).length
  const rate = [server ? 1.1 : 0, live * 0.4, 0.9]
  const r = useRef(rate); r.current = rate
  useEffect(() => { const t = setInterval(() => setGot(g => g.map((v, i) => (v >= 118 ? 0 : v + r.current[i]))), 60); return () => clearInterval(t) }, [])
  const Bar = ({ i, stuck }: { i: number; stuck: string }) => { const p = Math.min(100, got[i]); return <><div className="bar"><i style={{ width: `${p}%` }} /></div><p className={rate[i] ? '' : 'bad'}>{rate[i] ? (p >= 100 ? 'Downloaded' : `Downloading ${Math.floor(p)}%`) : `Stuck at ${Math.floor(p)}%. ${stuck}`}</p></> }
  const Sw = ({ on, f, children }: { on: boolean; f: () => void; children: string }) => <button className="switch" role="switch" aria-checked={on} onClick={f}><i />{children}</button>
  const all = server || live || site
  return (
    <div className="outage" role="group" aria-label="A model of three downloads">
      <div className="three">
        <section><h3>A link</h3><div className="machines"><Sw on={server} f={() => setServer(!server)}>Server</Sw></div><Bar i={0} stuck="The server is gone." /></section>
        <section><h3>A torrent</h3><div className="machines">{seeds.map((s, i) => <Sw key={i} on={s} f={() => setSeeds(seeds.map((v, j) => (j === i ? !v : v)))}>{`Seeder ${i + 1}`}</Sw>)}</div><Bar i={1} stuck="Nobody is seeding." /></section>
        <section className="ours"><h3>{brand.name}</h3><div className="machines"><Sw on={site} f={() => setSite(!site)}>This website</Sw></div><Bar i={2} stuck="" />{!site && <p className="dim">Read with the standalone reader and any Solana RPC.</p>}</section>
      </div>
      <button className="btn" onClick={() => { const v = !all; setServer(v); setSeeds([v, v, v]); setSite(v) }}>{all ? 'Switch everything off' : 'Switch everything back on'}</button><span className="dim">A model, not live downloads. Try the switches.</span>
    </div>
  )
}
/** Real hashing: change a letter and watch the check fail. */
function Tamper() {
  const first = 'Paid in full on 4 March. Signed, the harbour office.'
  const [text, setText] = useState(first), [want, setWant] = useState(''), [got, setGot] = useState('')
  useEffect(() => { sha256(new TextEncoder().encode(first)).then(h => setWant(hex(h))) }, [])
  useEffect(() => { sha256(new TextEncoder().encode(text)).then(h => setGot(hex(h))) }, [text])
  const ok = want === got
  return (
    <div className="tamper">
      <label className="field"><span>The file. Change anything in it.</span><input value={text} onChange={e => setText(e.target.value)} /></label>
      <div className="hashes mono"><span>Written on chain</span><code>{want.slice(0, 40)}</code><span>What you received</span><code>{[...got.slice(0, 40)].map((c, i) => <b key={i} className={c === want[i] ? '' : 'diff'}>{c}</b>)}</code></div>
      <p className={ok ? 'okay' : 'bad'}>{ok ? 'The same file. It opens.' : 'Not the same file. It is not opened.'}</p>
    </div>
  )
}
export function Why() {
  return (
    <article className="prose why">
      <h1>A file with no host to lose</h1>
      <p className="lead">A link lives as long as somebody pays for the server. A torrent lives as long as somebody seeds it. {brand.name} writes the file itself into Solana transactions, where every archive of the ledger holds a copy.</p>
      <Outage />
      <h2>A changed file is caught</h2>
      <p>The SHA-256 of every file is written on chain beside it, before the first piece. Your browser rebuilds the file, hashes it, and opens it only when the two agree.</p>
      <Tamper />
      <h2>What people put here</h2>
      <div className="uses">
        <p><b>Games and pages.</b> A single HTML file opens straight from its link, with no hosting bill behind it.</p>
        <p><b>Songs, clips and pictures.</b> They play in the library as soon as the last piece is checked.</p>
        <p><b>Releases.</b> Whoever downloads a build can see which wallet published it.</p>
        <p><b>Agreements and notes.</b> The block shows when they were written, and the hash shows they have not changed.</p>
      </div>
      <h2>What it is not for</h2>
      <p>Large archives: a transaction carries {PIECE} bytes, so a film takes thousands of them. Secrets without a password: everything on chain is public. Anything you may want to take back: nothing written can be erased.</p>
      <div className="row"><button className="btn main" onClick={() => set({ dialog: 'publish' })}><Icon n="publish" />Publish a file</button><button className="btn" onClick={() => go('docs')}>Read the docs</button></div>
    </article>
  )
}

// ------------------------------------------------------------------ docs

export const chapters = [['publish', 'Publish a file'], ['lock', 'Lock a file'], ['cost', 'What it costs'], ['read', 'How reading works'], ['without', 'Without this site'], ['format', 'The format'], ['limits', 'Limits and risks']] as const
function Cost() {
  const [v, setV] = useState(52), [rent, setRent] = useState(329_600)
  useEffect(() => { rpc().rent().then(setRent, () => {}) }, [])
  const bytes = Math.round(10 ** (3 + v / 100 * 4.4)), n = piecesOf(bytes), q = quote(n, rent, 0)
  return (
    <div className="cost">
      <label className="field"><span>File size: <b>{size(bytes)}</b></span><input type="range" min={0} max={100} value={v} onChange={e => setV(+e.target.value)} /></label>
      <dl className="price"><div><dt>Transactions</dt><dd>{(n + 2).toLocaleString()}</dd></div><div><dt>Network fees</dt><dd>{sol(q.fees)} SOL</dd></div><div><dt>Held while writing, then returned</dt><dd>{sol(q.held)} SOL</dd></div><div><dt>Time on the shared RPC</dt><dd>{span(n * 0.29 + 5)}</dd></div><div><dt>Time on your own RPC</dt><dd>{span(n * 0.04 + 5)}</dd></div></dl>
    </div>
  )
}
/** One transaction, drawn to scale. */
const SCALE = [['Signature', 65, 'a'], ['Accounts and settings', 156, 'b'], ['Piece number', 14, 'c'], ['Your file, as base64', 992, 'd']] as const
export function Docs() {
  const directory = useApp(s => s.directory)
  useEffect(() => { const f = () => { const id = location.hash.split('/')[2]; if (id) document.getElementById(id)?.scrollIntoView() }; f(); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return (
    <article className="prose docs">
      <h1>Using {brand.name}</h1>
      <p className="lead">From your first file to reading the chain without this site.</p>

      <h2 id="publish">Publish a file</h2>
      <ol className="steps">
        <li><b>Drop a file</b> anywhere on the window, or press Publish.</li>
        <li><b>Check the price.</b> It is worked out from the file and the network’s current rates.</li>
        <li><b>Sign once.</b> Your wallet sends the exact amount to the file’s own address.</li>
        <li><b>Watch it go in.</b> That address signs the pieces, seals the file and returns what is left.</li>
      </ol>
      <p>Keep the tab open while a file is written. If it closes, writing goes on when you come back in the same browser. A file you no longer want to finish can be stopped from its menu, and the unspent SOL goes back to you.</p>
      <p>To try it without a wallet, choose the test wallet and ask for free Devnet SOL.</p>

      <h2 id="lock">Lock a file</h2>
      <p>Tick “Lock with a password”. The file, its name and its type are sealed in your browser before anything is sent. Others still see that a locked file exists, how large it is and which wallet paid for it.</p>
      <p>The password goes nowhere, so nobody can reset it. Anyone may try to guess it for as long as the chain exists. Use the generated one, and send it separately from the link.</p>

      <h2 id="cost">What it costs</h2>
      <p>Solana charges 0.000005 SOL for a signature, and every piece needs one. {brand.name} adds nothing. On Mainnet, 0.000002 SOL more per transaction goes to Solana’s validators so that pieces land quickly.</p>
      <Cost />

      <h2 id="read">How reading works</h2>
      <p>No account stores the file. The bytes stay in the ledger, inside the memos of ordinary transactions. This is one of them, to scale:</p>
      <div className="scale" role="img" aria-label="A transaction of 1,227 bytes, of which 992 carry the file">{SCALE.map(([l, n, c]) => <i key={l} className={c} style={{ flexGrow: n }} />)}</div>
      <ul className="legend">{SCALE.map(([l, n, c]) => <li key={l}><i className={c} />{l}, {n} bytes{c === 'd' ? ` (${PIECE} before encoding)` : ''}</li>)}</ul>
      <ol>
        <li>Ask an RPC for the transactions of the file’s address. The answer includes their memos, a thousand at a time.</li>
        <li>Put the pieces in order. If someone else wrote to the address, keep only what its own key signed.</li>
        <li>Compare the SHA-256 with the entry, unpack, and open.</li>
      </ol>

      <h2 id="without">Without this site</h2>
      <p>The reader is one HTML file that does all of the above. Save it, open it from your disk, and give it an RPC address. It lists the directory, rebuilds files and opens locked ones.</p>
      <p><a className="btn" href="./reader.html" target="_blank" rel="noopener"><Icon n="out" />Open the reader</a></p>
      <p>The directory is every transaction that touches this address, for which nobody holds a key: <Out href={explorer('address', directory)}><span className="mono">{short(directory, 8)}</span></Out></p>

      <h2 id="format">The format</h2>
      <p>Everything is a memo that starts with <code>hf1</code>, written with Solana’s Memo program.</p>
      <div className="scrollx"><table><thead><tr><th>Memo</th><th>Signed by</th><th>Carries</th></tr></thead><tbody>
        <tr><td><code>hf1 open {'{…}'}</code></td><td>The owner’s wallet</td><td><code>f</code> address, <code>n</code> name, <code>t</code> type, <code>s</code> size, <code>b</code> bytes written, <code>p</code> pieces, <code>h</code> SHA-256 of the bytes written, <code>z</code> gzip, <code>l</code> locked</td></tr>
        <tr><td><code>hf1 p 17 …</code></td><td>The file’s address</td><td>The number of the piece, counted from 0, and {PIECE} bytes as base64</td></tr>
        <tr><td><code>hf1 seal …</code></td><td>The file’s address</td><td>Address and SHA-256. Returns the rest to the owner</td></tr>
        <tr><td><code>hf1 stop …</code></td><td>The file’s address</td><td>The same, for a file that was given up</td></tr></tbody></table></div>
      <p>A locked file is <code>HFLOCK 0 1</code>, a 16-byte salt, a 12-byte nonce, then AES-256-GCM over the name, the type and the bytes. The key is PBKDF2 with HMAC-SHA-256 and {ROUNDS.toLocaleString('en')} rounds.</p>

      <h2 id="limits">Limits and risks</h2>
      <dl className="qa">
        <dt>Can I delete a file?</dt><dd>No. You can hide it on your device, and the operator of a site can leave it out of the list. The transactions remain.</dd>
        <dt>Will every RPC find it?</dt><dd>Only those that keep old transactions. Some providers drop history after a few days, and Devnet is reset from time to time. For files that matter, use Mainnet with an archival RPC.</dd>
        <dt>Where is the file’s key?</dt><dd>In this browser’s storage until the file is sealed, then it is erased. It only ever holds the SOL for that one file. If you clear the storage half way, the file cannot be finished and that SOL is lost.</dd>
        <dt>Can a page I open reach my wallet?</dt><dd>No. It runs in a closed frame without network access. Still, never type a seed phrase into one.</dd>
        <dt>Has this been audited?</dt><dd>No. There is no program of its own to attack, only Solana’s System and Memo programs, but the site’s code has had no outside review.</dd>
        <dt>Which wallets work?</dt><dd>Those that follow the Wallet Standard and can sign transactions, such as Phantom, Solflare and Backpack.</dd>
      </dl>
    </article>
  )
}
