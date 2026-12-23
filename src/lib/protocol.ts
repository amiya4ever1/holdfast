/**
 * How a file lives on Solana, without a program of our own:
 *
 *   open   signed by the owner's wallet. Funds the file's own address, touches the
 *          directory address, and carries the entry as a memo.
 *   piece  signed by the file's address, one per 744 bytes, carried as base64 in a memo.
 *   seal   signed by the file's address. Marks the file complete and sends what is left back.
 *   stop   the same as seal for a file that was given up.
 */
import { base64, parseWire, base58 } from './tx'
import { gunzip, hashOf, sha256 } from './codec'
import { scratch, type Scratch } from './scratch'
import type { Rpc, SigInfo } from './rpc'

export const TAG = 'hf1'
export const PIECE = 744
export const FEE = 5000
/** The Memo program checks every byte as text: a full piece takes 353,811 units. */
export const UNITS = 400_000
export const MAX_READ = 600_000_000

export interface Entry {
  address: string; name: string; type: string
  /** Size of the file, and of the body that was really written. */
  size: number; body: number; pieces: number; hash: string
  gz: boolean; locked: boolean
  status: 'writing' | 'sealed' | 'stopped'
  slot: number; time: number | null; openSig: string
}
export interface LedgerRow { slot: number | null; sig: string; file: string; action: string; size: number | null; status: string; local?: boolean }

export const pieceMemo = (i: number, bytes: Uint8Array) => `${TAG} p ${i} ${base64.encode(bytes)}`
export const openMemo = (e: Pick<Entry, 'address' | 'name' | 'type' | 'size' | 'body' | 'pieces' | 'hash' | 'gz' | 'locked'>) =>
  `${TAG} open ` + JSON.stringify({ f: e.address, n: e.name, t: e.type, s: e.size, b: e.body, p: e.pieces, h: e.hash, z: +e.gz, l: +e.locked })
export const endMemo = (kind: 'seal' | 'stop', address: string, hash: string) => `${TAG} ${kind} ${address} ${hash}`

export const directoryAddress = async (seed: string) => base58.encode(await sha256(new TextEncoder().encode(seed)))
export const piecesOf = (n: number) => Math.ceil(n / PIECE)
export const pieceSize = (e: Pick<Entry, 'body'>, i: number) => Math.min(PIECE, e.body - i * PIECE)

/** Names come from strangers: no control or direction-changing characters, and a sane length. */
export const cleanName = (s: string) => s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 120) || 'Untitled'

function parseOpen(text: string, info: { slot: number; blockTime: number | null; signature: string }): Entry | null {
  const m = text.match(/hf1 open (\{.*\})/)
  if (!m) return null
  try {
    const o = JSON.parse(m[1])
    const ok = typeof o.f === 'string' && base58.decode(o.f).length === 32 && typeof o.n === 'string' && typeof o.t === 'string' &&
      [o.s, o.b, o.p].every(v => Number.isSafeInteger(v) && v >= 0) && o.b > 0 && o.p === piecesOf(o.b) && /^[0-9a-f]{64}$/.test(o.h)
    if (!ok) return null
    return {
      address: o.f, name: cleanName(o.n), type: o.t.toLowerCase().slice(0, 80), size: o.s, body: o.b, pieces: o.p, hash: o.h, gz: !!o.z, locked: !!o.l,
      status: 'writing', slot: info.slot, time: info.blockTime, openSig: info.signature,
    }
  } catch { return null }
}

/** Some RPCs leave the memo out of the list. Then the transaction itself is asked. */
export async function memoOf(rpc: Rpc, s: SigInfo) {
  if (s.memo != null) return s.memo
  const tx = await rpc.transaction(s.signature)
  return tx ? parseWire(base64.decode(tx.transaction[0])).memos.join('; ') : ''
}
async function pages(rpc: Rpc, address: string, max: number, onPage?: (n: number) => void) {
  const all: SigInfo[] = []
  for (let before: string | undefined; all.length < max;) {
    const page = await rpc.signatures(address, before)
    all.push(...page.filter(s => !s.err))
    onPage?.(all.length)
    if (page.length < 1000) break
    before = page[page.length - 1].signature
  }
  return all.reverse()
}

export async function readDirectory(rpc: Rpc, directory: string): Promise<Entry[]> {
  const files = new Map<string, Entry>()
  for (const s of await pages(rpc, directory, 5000)) {
    const text = await memoOf(rpc, s)
    const e = parseOpen(text, s)
    // The first entry for an address wins, so nobody can overwrite another's later.
    if (e) { if (!files.has(e.address)) files.set(e.address, e); continue }
    const end = text.match(/hf1 (seal|stop) (\w{32,44}) ([0-9a-f]{64})/)
    const f = end && files.get(end[2])
    if (!f || f.hash !== end[3] || f.status !== 'writing') continue
    if (end![1] === 'stop') {
      // Anybody can write a memo, so check that the file's own key asked for this.
      const tx = await rpc.transaction(s.signature)
      if (!tx || parseWire(base64.decode(tx.transaction[0])).payer !== f.address) continue
    }
    f.status = end![1] === 'seal' ? 'sealed' : 'stopped'
  }
  return [...files.values()].reverse()
}

export interface Rebuilt { entry: Entry; owner: string; body: Blob; rows: LedgerRow[] }
/** The table of a file lists this many pieces. A large file has hundreds of thousands. */
export const ROWS = 2000
/** Pieces gathered in memory before they are handed to the browser as a Blob. */
const SPAN = 1024

/** Rebuilds a file from nothing but its address and an RPC. The RPC tells the newest first, so the entry comes last. */
export async function readFile(rpc: Rpc, address: string, onProgress?: (have: number, of: number) => void, expected = 0): Promise<Rebuilt> {
  let entry: Entry | null = null, end: LedgerRow | null = null, status: Entry['status'] = 'writing', have = 0, of = expected
  const sigs: string[] = [], slots: number[] = [], room = Math.ceil(MAX_READ / PIECE)
  /** Pieces are gathered here a run at a time, then put in the scratch file. */
  const spans = new Map<number, { bytes: Uint8Array<ArrayBuffer>; n: number }>()
  let out: Scratch | null = null
  const flush = async (k: number) => { out ??= await scratch(of * PIECE); await out.write(k * SPAN * PIECE, spans.get(k)!.bytes); spans.delete(k) }
  /** Lengths and checksums of the pieces, and the transactions of those written more than once with different bytes. */
  const lengths = new Uint16Array(room), sums = new Uint32Array(room), rivals = new Map<number, string[]>()
  const [salt, odd] = crypto.getRandomValues(new Uint32Array(2)), mix = odd | 1
  async function take(i: number, bytes: Uint8Array, s: SigInfo) {
    let sum = salt; for (const b of bytes) { sum = Math.imul(sum ^ b, mix); sum ^= sum >>> 15 }
    sum >>>= 0
    if (sigs[i]) {
      if (lengths[i] !== bytes.length || sums[i] !== sum) rivals.set(i, [...(rivals.get(i) ?? [sigs[i]]), s.signature])
      return
    }
    const k = Math.floor(i / SPAN)
    if (!spans.has(k)) spans.set(k, { bytes: new Uint8Array(SPAN * PIECE), n: 0 })
    const span = spans.get(k)!
    span.bytes.set(bytes, (i % SPAN) * PIECE)
    sigs[i] = s.signature; slots[i] = s.slot; lengths[i] = bytes.length; sums[i] = sum; have++; of = Math.max(of, i + 1)
    if (++span.n === SPAN) await flush(k)
  }

  let any = false
  for (let before: string | undefined; ;) {
    const page = await rpc.signatures(address, before)
    any ||= page.length > 0
    for (const [n, s] of page.entries()) {
      if (s.err) continue
      const text = await memoOf(rpc, s), m = text.match(/hf1 p (\d+) ([A-Za-z0-9+/=]+)/)
      if (m) {
        if (+m[1] < room && m[2].length <= 992) { let b; try { b = base64.decode(m[2]) } catch { continue } if (b.length) await take(+m[1], b, s) }
      } else {
        const e = parseOpen(text, s)
        // Several may claim the address. The first one ever written counts.
        if (e?.address === address) entry = e
        else if (/hf1 (seal|stop) /.test(text)) {
          status = text.includes('hf1 seal') ? 'sealed' : 'stopped'
          end = { slot: s.slot, sig: s.signature, file: '', action: status === 'sealed' ? 'Seal' : 'Stop', size: null, status: 'Read' }
        }
      }
      if (n % 100 === 0) { onProgress?.(have, of); await new Promise(r => setTimeout(r)) }
    }
    if (page.length < 1000) break
    before = page[page.length - 1].signature
  }
  if (!any) throw new Error('No file was found at this address.')
  if (!entry) throw new Error('This address holds no file entry.')
  const e: Entry = { ...(entry as Entry), status }
  if (e.body > MAX_READ) throw new Error('This file is too large to open in a browser.')
  have = 0; for (let i = 0; i < e.pieces; i++) if (sigs[i]) have++
  onProgress?.(have, e.pieces)
  if (have < e.pieces) throw new Error(`Only ${have} of ${e.pieces} pieces are on chain. The file was never finished, or this RPC does not keep its history.`)

  for (const k of [...spans.keys()]) await flush(k)
  const build = async () => {
    for (let i = 0; i < e.pieces; i++) if (lengths[i] !== pieceSize(e, i)) return null
    const body = await out!.blob(e.body)
    return body.size === e.body && await hashOf(body) === e.hash ? body : null
  }
  let body = await build()
  if (!body && rivals.size) {
    // Anyone can mention an address. Keep only pieces the file's own key signed.
    for (const [i, all] of rivals) for (const sig of all) {
      const tx = i < e.pieces ? await rpc.transaction(sig) : null, wire = tx && parseWire(base64.decode(tx.transaction[0]))
      const m = wire?.payer === address && wire.memos.join('; ').match(/hf1 p (\d+) ([A-Za-z0-9+/=]+)/)
      const bytes = m && +m[1] === i ? base64.decode(m[2]) : null
      if (bytes?.length !== pieceSize(e, i)) continue
      await out!.write(i * PIECE, new Uint8Array(bytes))
      lengths[i] = bytes.length; sigs[i] = sig
      break
    }
    body = await build()
  }
  if (!body) throw new Error('The rebuilt bytes do not match the SHA-256 in the entry. The file was not opened.')
  const tx = await rpc.transaction(e.openSig), owner = tx ? parseWire(base64.decode(tx.transaction[0])).payer : ''
  const row = { file: e.name, status: 'Read' }
  const rows: LedgerRow[] = [{ ...row, slot: e.slot, sig: e.openSig, action: 'Open', size: null }]
  for (let i = 0; i < Math.min(ROWS, e.pieces); i++) rows.push({ ...row, slot: slots[i], sig: sigs[i], action: `Piece ${i + 1}`, size: pieceSize(e, i) })
  if (end) rows.push(end)
  return { entry: e, owner, body, rows }
}

export const unpack = async (e: Entry, body: Blob) => (e.gz ? gunzip(body, Math.min(MAX_READ, e.size + 1)) : body)
