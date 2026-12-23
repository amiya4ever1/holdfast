/** The standalone reader. It shares the reading code with the site and nothing else. */
import { brand, clusters, RELAY } from './brand'
import { directoryAddress, readDirectory, readFile, unpack, TAG } from './lib/protocol'
import { Rpc } from './lib/rpc'
import { unlock } from './lib/codec'
import { size } from './lib/kinds'
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const say = (t: string, bad = false) => { $('say').textContent = t; $('say').className = bad ? 'bad' : '' }
const input = (id: string) => $<HTMLInputElement>(id)
input('rpc').value = clusters.devnet.rpc
// Opened from the site, it starts with the site's own Mainnet RPC if there is one.
if (location.protocol.startsWith('http')) fetch(RELAY).then(r => r.json()).then(j => { if (j.ready) input('rpc').value = new URL(RELAY, location.href).href }).catch(() => {})
const rpc = () => { const u = input('rpc').value.trim(); return new Rpc(u, u.endsWith('/api/rpc') || Object.values(clusters).some(c => c.rpc === u)) }
const guard = (f: () => Promise<void>) => async (e?: Event) => { e?.preventDefault(); try { await f() } catch (x) { say((x as Error).message, true) } }
function save(bytes: Uint8Array, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/octet-stream' })); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000)
}
async function fetchFile() {
  const a = input('file').value.trim().split('/').pop()!
  say('Looking up its transactions')
  const r = await readFile(rpc(), a, (n, of) => say(`${n} of ${of} pieces`))
  if (r.entry.locked) {
    const p = input('pass').value
    if (!p) { say('This file is locked. Type its password, then press Rebuild again.', true); input('pass').focus(); return }
    const u = await unlock(r.body, p); save(u.bytes, u.name)
    return say(`Saved ${u.name}. SHA-256 matches.`)
  }
  save(await unpack(r.entry, r.body), r.entry.name)
  say(`Saved ${r.entry.name}. SHA-256 matches ${r.entry.hash}. Paid for by ${r.owner}.`)
}
$('get').addEventListener('submit', guard(fetchFile))
$('list').addEventListener('click', guard(async () => {
  say('Reading the directory')
  const l = (await readDirectory(rpc(), await directoryAddress(`${TAG}:${brand.directorySeed}`))).filter(e => e.status !== 'stopped')
  $('rows').replaceChildren(...l.map(e => {
    const tr = document.createElement('tr')
    for (const t of [e.name, size(e.size), e.status === 'sealed' ? 'On chain' : 'Unfinished', e.time ? new Date(e.time * 1000).toLocaleDateString() : '']) { const td = document.createElement('td'); td.textContent = t; tr.append(td) }
    const b = document.createElement('button'); b.textContent = 'Rebuild'; b.onclick = guard(() => { input('file').value = e.address; return fetchFile() })
    const td = document.createElement('td'); td.append(b); tr.append(td)
    return tr
  }))
  say(l.length ? `${l.length} files` : 'The directory is empty on this network.')
}))
document.title = `${brand.name} reader`; $('name').textContent = `${brand.name} reader`
