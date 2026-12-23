import { useEffect, useState } from 'react'
import { brand, MAX_FILE, PRIORITY } from '../brand'
import { go, rpc, useApp } from '../state'
import { ROUNDS } from '../lib/codec'
import { PIECE, piecesOf } from '../lib/protocol'
import { quote } from '../lib/writer'
import { short, size, sol, span } from '../lib/kinds'
import { Icon } from './icons'
import { explorer, Out } from './bits'

const chapters = [['publish', 'Publish a file'], ['lock', 'Lock a file'], ['cost', 'What it costs'], ['read', 'How reading works'], ['without', 'Without this site'], ['format', 'The format'], ['limits', 'Limits and risks']] as const
function Cost() {
  const [v, setV] = useState(52), [rent, setRent] = useState(329_600)
  useEffect(() => { rpc().rent().then(setRent, () => {}) }, [])
  const bytes = Math.round(10 ** (3 + v / 100 * 5.699)), n = piecesOf(bytes), q = quote(n, rent, PRIORITY)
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
    <div className="docs wrap">
    <nav aria-label="Chapters">{chapters.map(([id, t]) => <button key={id} onClick={() => { go('docs', id); document.getElementById(id)?.scrollIntoView() }}>{t}</button>)}</nav>
    <article className="prose">
      <h1>Docs</h1>
      <p className="lead">From your first file to reading the chain without this site.</p>

      <h2 id="publish">Publish a file</h2>
      <ol className="steps">
        <li><b>Drop a file</b> anywhere on the window, or press Publish.</li>
        <li><b>Check the price.</b> It is worked out from the file and the network’s current rates.</li>
        <li><b>Sign once.</b> Your wallet sends the exact amount to the file’s own address.</li>
        <li><b>Watch it go in.</b> That address signs the pieces, seals the file and returns what is left.</li>
      </ol>
      <p>Keep the tab open while a file is written. If it closes, writing goes on when you come back in the same browser. A file you no longer want to finish can be stopped from its menu in the library, and the unspent SOL goes back to you.</p>

      <h2 id="lock">Lock a file</h2>
      <p>Tick “Lock with a password”. The file, its name and its type are sealed in your browser before anything is sent. Others still see that a locked file exists, how large it is and which wallet paid for it.</p>
      <p>The password goes nowhere, so nobody can reset it. Anyone may try to guess it for as long as the chain exists. Use the generated one, and send it separately from the link.</p>

      <h2 id="cost">What it costs</h2>
      <p>Solana charges 0.000005 SOL for a signature, and every piece needs one. {brand.name} adds nothing. A further 0.000002 SOL per transaction goes to Solana’s validators so that pieces land quickly.</p>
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
      <p>A locked file is <code>HFLOCK 0 2</code>, a 16-byte salt, a 7-byte nonce, then the name, the type and the bytes in frames of 1 MiB, each sealed with AES-256-GCM. The nonce of a frame ends in its number and in whether it is the last. The key is PBKDF2 with HMAC-SHA-256 and {ROUNDS.toLocaleString('en')} rounds.</p>

      <h2 id="limits">Limits and risks</h2>
      <dl className="qa">
        <dt>How large can a file be?</dt><dd>{size(MAX_FILE)}. That is about {Math.round(piecesOf(MAX_FILE) / 1000)},000 transactions, so it costs several SOL and takes days on a shared RPC. The calculator above shows both for any size.</dd>
        <dt>Can I delete a file?</dt><dd>No. You can hide it on your device, and the operator of a site can leave it out of the list. The transactions remain.</dd>
        <dt>Will every RPC find it?</dt><dd>Only those that keep old transactions. Some providers drop history after a few days. For files that matter, use an archival RPC.</dd>
        <dt>Why can publishing be switched off?</dt><dd>Reading a file back needs an RPC that keeps old transactions and answers browsers. The free public Mainnet endpoints do not promise both. It works as soon as the owner of the site adds such an RPC, or you set your own in the network settings.</dd>
        <dt>Where is the file’s key?</dt><dd>In this browser’s storage until the file is sealed, then it is erased. It only ever holds the SOL for that one file. If you clear the storage half way, the file cannot be finished and that SOL is lost.</dd>
        <dt>Can a page I open reach my wallet?</dt><dd>No. It runs in a closed frame without network access. Still, never type a seed phrase into one.</dd>
        <dt>Has this been audited?</dt><dd>No. There is no program of its own to attack, only Solana’s System and Memo programs, but the site’s code has had no outside review.</dd>
        <dt>Which wallets work?</dt><dd>Those that follow the Wallet Standard and can sign transactions, such as Phantom, Solflare and Backpack.</dd>
      </dl>
    </article>
    </div>
  )
}
