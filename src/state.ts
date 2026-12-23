import { useSyncExternalStore } from 'react'
import { brand, clusters, RELAY, type ClusterId } from './brand'
import { Rpc, traffic } from './lib/rpc'
import { directoryAddress, readDirectory, readFile, unpack, type Entry, type LedgerRow, type Rebuilt, TAG, PIECE } from './lib/protocol'
import { readSample, samples } from './lib/samples'
import { jobsDb, local } from './lib/store'
import { connect, testWallet, usable, type Connected } from './lib/wallets'
import { end, fund, write, type Draft, type Job } from './lib/writer'
import { newKey } from './lib/tx'

export type Page = 'home' | 'library' | 'file' | 'docs'
export type Filter = { by: 'all' | 'writing' | 'chain' | 'samples' } | { by: 'kind'; kind: string } | { by: 'folder'; id: string }
export interface Item extends Entry { source: 'chain' | 'sample'; job?: Job }
export interface Folder { id: string; name: string; files: string[] }
export interface Net { online: 'connecting' | 'live' | 'polling' | 'offline'; slot: number; ticks: { slot: number; ms: number }[]; tps: number; slotMs: number; epoch: number; epochPct: number }
export interface Reading { address: string; have: number; of: number; rows: LedgerRow[]; done: boolean; error: string; owner?: string }

const emptyNet: Net = { online: 'connecting', slot: 0, ticks: [], tps: 0, slotMs: 0, epoch: 0, epochPct: 0 }
const state = {
  page: 'home' as Page, cluster: local.get<ClusterId>('network', 'mainnet'),
  customRpc: local.get<Partial<Record<ClusterId, string>>>('rpc', {}),
  /** Whether the site has a Mainnet RPC of its own that keeps history. */
  relay: false,
  directory: '', entries: [] as Entry[], loading: true, listError: '', samples: [] as Entry[], jobs: [] as Job[],
  net: emptyNet, speed: { down: 0, up: 0 },
  wallet: null as Connected | null, balance: null as number | null,
  filter: { by: 'all' } as Filter, query: '',
  folders: local.get<Folder[]>('folders', []), hiddenHere: local.get<string[]>('hidden', []),
  reading: {} as Record<string, Reading>,
  dialog: null as null | 'publish' | 'wallet' | 'settings' | 'address',
  viewing: '', droppedFile: null as File | null,
  toasts: [] as { id: number; text: string; bad?: boolean }[],
}
export type State = typeof state
const subs = new Set<() => void>()
let snap: State = { ...state }
export const get = () => snap
export function set(p: Partial<State>) { snap = { ...snap, ...p }; subs.forEach(f => f()) }
export const useApp = <T,>(sel: (s: State) => T) => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => sel(snap))

let toastId = 0
export function toast(text: string, bad = false) {
  const id = ++toastId
  set({ toasts: [...snap.toasts.slice(-2), { id, text, bad }] })
  setTimeout(() => set({ toasts: snap.toasts.filter(t => t.id !== id) }), bad ? 9000 : 4000)
}
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e)) || 'Something went wrong.'
export const saveFolders = (folders: Folder[]) => { local.set('folders', folders); set({ folders }) }

// ------------------------------------------------------------------ network

const rpcs = new Map<string, Rpc>()
export function rpc(c: ClusterId = snap.cluster) {
  const own = snap.customRpc[c], relay = !own && c === 'mainnet' && snap.relay
  const url = own || (relay ? new URL(RELAY, location.href).href : clusters[c].rpc)
  let r = rpcs.get(url)
  if (!r) rpcs.set(url, r = relay ? new Rpc(url, true, clusters[c].rpc.replace(/^http/, 'ws')) : new Rpc(url, !own && clusters[c].publicRpc))
  return r
}
/** Slots and speed come from the public endpoint, to leave the site's own plan to the files. */
const pulse = (c: ClusterId) => {
  if (snap.customRpc[c] || !snap.relay || c !== 'mainnet') return rpc(c)
  let r = rpcs.get(clusters[c].rpc)
  if (!r) rpcs.set(clusters[c].rpc, r = new Rpc(clusters[c].rpc, true))
  return r
}
/** Files can be written and read back only where old transactions are kept. */
export const keeps = (s: Pick<State, 'customRpc' | 'relay'>, c: ClusterId) => !!s.customRpc[c] || clusters[c].keeps || (c === 'mainnet' && s.relay)
let live: { stop: () => void } | null = null
let refreshTimer = 0
function goLive() {
  live?.stop()
  let dead = false, ws: WebSocket | null = null, retry = 0, last = 0, timer = 0, slotSub = 0
  const c = snap.cluster, r = pulse(c)
  set({ net: { ...emptyNet } })
  const tick = (slot: number) => {
    const now = performance.now(), n = snap.net
    if (slot <= n.slot) return
    const ms = last ? (now - last) / (slot - n.slot) : 0
    last = now
    set({ net: { ...n, slot, online: 'live', ticks: ms && ms < 5000 ? [...n.ticks.slice(-159), { slot, ms }] : n.ticks } })
  }
  const dial = () => {
    if (dead) return
    try { ws = new WebSocket(r.socket) } catch { return }
    const me = ws
    ws.onopen = () => {
      retry = 0
      me.send(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'slotSubscribe' }))
      me.send(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'logsSubscribe', params: [{ mentions: [snap.directory] }, { commitment: 'confirmed' }] }))
    }
    ws.onmessage = e => {
      if (dead) return
      const m = JSON.parse(e.data)
      if (m.id === 1) slotSub = m.result
      if (m.method === 'slotNotification' && m.params.subscription === slotSub) tick(m.params.result.slot)
      if (m.method === 'logsNotification') { clearTimeout(refreshTimer); refreshTimer = window.setTimeout(() => refresh(true), 700) }
    }
    ws.onclose = () => { if (!dead) { last = 0; timer = window.setTimeout(dial, Math.min(30_000, 1500 * 2 ** retry++)) } }
  }
  const poll = async () => {
    if (dead || document.hidden) return
    try {
      const [perf] = await r.call<{ numTransactions: number; samplePeriodSecs: number; numSlots: number }[]>('getRecentPerformanceSamples', [1], 2)
      const ep = await r.call<{ absoluteSlot: number; epoch: number; slotIndex: number; slotsInEpoch: number }>('getEpochInfo', [], 2)
      if (dead || snap.cluster !== c) return
      const n = snap.net
      set({ net: { ...n, slot: Math.max(n.slot, ep.absoluteSlot), online: n.online === 'live' && ws?.readyState === 1 ? 'live' : 'polling', epoch: ep.epoch, epochPct: ep.slotIndex / ep.slotsInEpoch,
        tps: perf ? perf.numTransactions / perf.samplePeriodSecs : 0, slotMs: perf?.numSlots ? perf.samplePeriodSecs * 1000 / perf.numSlots : 0 } })
      if (snap.wallet) loadBalance()
    } catch { if (!dead) set({ net: { ...snap.net, online: 'offline' } }) }
  }
  dial(); poll()
  const every = window.setInterval(poll, 20_000)
  live = { stop() { dead = true; ws?.close(); clearTimeout(timer); clearInterval(every) } }
}
export async function refresh(quiet = false) {
  const c = snap.cluster
  if (!quiet) set({ loading: true, listError: '' })
  try {
    const list = await readDirectory(rpc(), snap.directory)
    if (snap.cluster === c) set({ entries: list, loading: false, listError: '' })
  } catch (e) { if (snap.cluster === c) set({ loading: false, listError: message(e) }) }
}
export function setCluster(c: ClusterId) {
  if (snap.wallet?.test && c !== 'devnet') { set({ wallet: null, balance: null }); toast('The test wallet only works on Devnet, so it was disconnected.') }
  local.set('network', c)
  set({ cluster: c, entries: [], reading: Object.fromEntries(Object.entries(snap.reading).filter(([k]) => k.startsWith('sample-'))), balance: null })
  goLive(); refresh(); loadBalance()
}
export async function setRpc(c: ClusterId, url: string) {
  if (url) {
    const u = new URL(url)
    const here = /^(localhost|127\.0\.0\.1)$/.test(u.hostname)
    if (u.protocol !== 'https:' && !here) throw new Error('Use an https address.')
    const genesis = await new Rpc(url, false).call<string>('getGenesisHash', [], 2)
    if (genesis !== clusters[c].genesis && !here) throw new Error(`That RPC does not serve ${clusters[c].label}.`)
  }
  const next = { ...snap.customRpc, [c]: url || undefined }
  local.set('rpc', next); set({ customRpc: next })
  if (c === snap.cluster) setCluster(c)
}

// ------------------------------------------------------------------ files

export function items(s: State): Item[] {
  const hidden = new Set([...brand.hidden, ...s.hiddenHere])
  const jobs = new Map(s.jobs.filter(j => j.cluster === s.cluster).map(j => [j.id, j]))
  const chain: Item[] = s.entries.filter(e => e.status !== 'stopped' && !hidden.has(e.address)).map(e => ({ ...e, source: 'chain', job: jobs.get(e.address) }))
  const known = new Set(s.entries.map(e => e.address))
  const own: Item[] = [...jobs.values()].filter(j => !known.has(j.id) && j.state !== 'stopped' && j.openSig).map(j => ({
    ...j, address: j.id, status: j.state === 'sealed' ? 'sealed' : 'writing', slot: j.openSlot ?? 0, time: j.created / 1000, source: 'chain', job: j }))
  return [...own, ...chain, ...s.samples.map(e => ({ ...e, source: 'sample' as const }))]
}
const cache = new Map<string, Promise<Rebuilt>>()
/** Reads a file once, and reports each step to whoever shows it. */
export function read(address: string): Promise<Rebuilt> {
  const key = snap.cluster + address
  let p = cache.get(key)
  if (p) return p
  const put = (r: Partial<Reading>) => set({ reading: { ...snap.reading, [address]: { ...(snap.reading[address] ?? { address, have: 0, of: 0, rows: [], done: false, error: '' }), ...r } } })
  put({ error: '', done: false })
  p = address.startsWith('sample-') ? readSample(address) : readFile(rpc(), address, (have, of, rows) => put({ have, of, rows }))
  cache.set(key, p)
  p.then(r => { put({ have: r.entry.pieces, of: r.entry.pieces, rows: r.rows, done: true, owner: r.owner }); if (cache.size > 12) cache.delete(cache.keys().next().value!) },
    e => { cache.delete(key); put({ error: message(e) }) })
  return p
}
export const contents = async (address: string) => { const r = await read(address); return { ...r, bytes: r.entry.locked ? r.body : await unpack(r.entry, r.body) } }
export const linkTo = (address: string) =>
  `${location.href.split('#')[0]}#/f/${address.startsWith('sample-') ? 'sample/' + address.slice(7) : snap.cluster + '/' + address}`
export async function copy(text: string, what: string) {
  try { await navigator.clipboard.writeText(text); toast(`${what} copied`) } catch { toast('This browser did not allow copying. ' + text, true) }
}
export function view(address: string) { set({ dialog: null }); location.hash = linkTo(address).split('#')[1] }
export function closeDialog() {
  set({ dialog: null, droppedFile: null })
}
export function go(page: Page, anchor = '') { location.hash = page === 'home' ? '/' : '/' + page + (anchor ? '/' + anchor : '') }
export function download(bytes: Uint8Array, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/octet-stream' })); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000)
}

// ------------------------------------------------------------------ wallet

export async function loadBalance() {
  const w = snap.wallet
  if (!w) return
  try { const b = await rpc().balance(w.address); if (snap.wallet?.address === w.address) set({ balance: b }) } catch { /* shown as offline already */ }
}
export function useWallet(w: Connected | null) {
  set({ wallet: w, balance: null })
  local.set('wallet', w ? (w.test ? 'test' : w.name) : '')
  loadBalance()
}
export function disconnect() { snap.wallet?.disconnect(); useWallet(null) }
export async function connectNamed(name: string, silent = false) {
  if (name === 'test') { if (snap.cluster !== 'devnet') setCluster('devnet'); return useWallet(await testWallet()) }
  const w = usable().find(x => x.name === name)
  if (!w) return
  const c = await connect(w, useWallet, silent)
  if (c) useWallet(c)
}

// ------------------------------------------------------------------ publishing

const stops = new Set<string>()
const bump = () => set({ jobs: [...snap.jobs] })
function drive(job: Job) {
  stops.delete(job.id)
  return write(rpc(job.cluster), snap.directory, job, bump, () => stops.has(job.id)).then(() => {
    if (job.state === 'sealed') {
      toast(`${job.name} is on chain`)
      job.secret = new Uint8Array(); job.bytes = new Uint8Array()
      jobsDb.del(job.id).catch(() => {})
      loadBalance(); refresh(true)
    }
  })
}
export async function publish(draft: Draft, body: Uint8Array, priority: number): Promise<Job> {
  const w = snap.wallet
  if (!w) throw new Error('Connect a wallet first.')
  const c = snap.cluster, key = await newKey()
  const job: Job = { ...draft, id: key.address, secret: key.secret, cluster: c, owner: w.address, bytes: body, openSig: '', openSlot: null, done: {}, endSig: '', state: 'funding', priority, created: Date.now(), error: '' }
  await fund(rpc(c), snap.directory, job, wire => w.sign(wire, clusters[c].chain))
  set({ jobs: [job, ...snap.jobs] })
  loadBalance()
  drive(job)
  return job
}
export const pause = (j: Job) => { stops.add(j.id) }
export const resume = (j: Job) => { drive(j) }
export async function giveUp(j: Job) {
  stops.add(j.id)
  for (let i = 0; i < 60 && j.state === 'writing'; i++) await new Promise(r => setTimeout(r, 500))
  try { await end(rpc(j.cluster), snap.directory, j, 'stop'); await jobsDb.del(j.id); set({ jobs: snap.jobs.filter(x => x !== j) }); toast('Stopped. What was left is back in your wallet.'); loadBalance(); refresh(true) }
  catch (e) { toast(message(e), true) }
}
export function rowsOf(j: Job): LedgerRow[] {
  const rows: LedgerRow[] = [{ slot: j.openSlot, sig: j.openSig, file: j.name, action: 'Open', size: null, status: j.openSlot ? 'Confirmed' : 'Sent' }]
  for (const [i, d] of Object.entries(j.done)) rows.push({ slot: d.slot, sig: d.sig, file: j.name, action: `Piece ${+i + 1}`, size: Math.min(PIECE, j.body - +i * PIECE), status: 'Confirmed' })
  if (j.endSig) rows.push({ slot: null, sig: j.endSig, file: j.name, action: 'Seal', size: null, status: j.state === 'sealed' ? 'Confirmed' : 'Sent' })
  return rows
}

// ------------------------------------------------------------------ start

const scrolled: Partial<Record<Page, number>> = {}
function route() {
  const [, a, b, c] = location.hash.split('/')
  scrolled[snap.page] = scrollY
  const turn = (page: Page, more: Partial<State> = {}) => {
    const same = page === snap.page && (more.viewing ?? '') === (page === 'file' ? snap.viewing : '')
    set({ page, dialog: null, ...more })
    if (!same) requestAnimationFrame(() => scrollTo(0, page === 'library' ? scrolled.library ?? 0 : 0))
  }
  if (a === 'f' && c) {
    if (b === 'sample') return turn('file', { viewing: 'sample-' + c })
    if (b === 'devnet' || b === 'mainnet') { if (b !== snap.cluster) setCluster(b); return turn('file', { viewing: c }) }
  }
  turn(a === 'docs' || a === 'library' ? a : 'home')
}
/** Asks once whether the owner of the site has given it a Mainnet RPC. */
const askRelay = () => fetch(RELAY, { signal: AbortSignal.timeout(6000) }).then(r => r.json()).then(j => j.ready === true, () => false)
let started = false
export async function start() {
  if (started) return
  started = true
  set({ directory: await directoryAddress(`${TAG}:${brand.directorySeed}`) })
  route()
  const relay = askRelay()
  // Do not hold the page up for it: a late yes switches over.
  if (await Promise.race([relay, new Promise<boolean>(ok => setTimeout(ok, 1500, false))])) set({ relay: true })
  else relay.then(yes => { if (yes) { set({ relay: true }); refresh(); loadBalance() } })
  goLive(); refresh()
  addEventListener('hashchange', route)
  let last = { ...traffic }
  setInterval(() => {
    const now = { ...traffic }, s = { down: now.down - last.down, up: now.up - last.up }
    last = now
    if (s.down !== snap.speed.down || s.up !== snap.speed.up) set({ speed: s })
  }, 1000)
  samples().then(l => set({ samples: l.map(s => s.entry) }))
  jobsDb.all<Job>().then(all => {
    const keep = all.filter(j => j.openSig ? true : (Date.now() - j.created > 600_000 && jobsDb.del(j.id), false))
    set({ jobs: keep }); keep.forEach(j => { if (j.state !== 'paused') drive(j) })
  }).catch(() => {})
  const name = local.get('wallet', '')
  if (name) setTimeout(() => connectNamed(name, true).catch(() => {}), 400)
}
