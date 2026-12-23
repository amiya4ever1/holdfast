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
import { gunzip, hex, sha256 } from './codec'
import type { Rpc, SigInfo } from './rpc'

export const TAG = 'hf1'
export const PIECE = 744
export const FEE = 5000
/** The Memo program checks every byte as text: a full piece takes 353,811 units on Devnet. */
export const UNITS = 400_000
export const MAX_READ = 64_000_000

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
export const pieceAt = (body: Uint8Array, i: number) => body.subarray(i * PIECE, (i + 1) * PIECE)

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
async function memoOf(rpc: Rpc, s: SigInfo) {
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

export interface Rebuilt { entry: Entry; owner: string; body: Uint8Array; rows: LedgerRow[] }

/** Rebuilds a file from nothing but its address and an RPC. */
export async function readFile(rpc: Rpc, address: string, onProgress?: (have: number, of: number, rows: LedgerRow[]) => void): Promise<Rebuilt> {
  const list = await pages(rpc, address, 100_000)
  if (!list.length) throw new Error('No file was found at this address on this network.')
  let entry: Entry | null = null, owner = ''
  const found = new Map<number, { data: string; s: SigInfo }[]>()
  const rows: LedgerRow[] = []
  let have = 0
  for (const s of list) {
    const text = await memoOf(rpc, s)
    if (!entry) {
      const e = parseOpen(text, s)
      if (e?.address === address) {
        const tx = await rpc.transaction(s.signature)
        owner = tx ? parseWire(base64.decode(tx.transaction[0])).payer : ''
        entry = e
        if (e.body > MAX_READ) throw new Error('This file is too large to open in a browser.')
        rows.push({ slot: s.slot, sig: s.signature, file: e.name, action: 'Open', size: null, status: 'Read' })
      }
      continue
    }
    const m = text.match(/hf1 p (\d+) ([A-Za-z0-9+/=]+)/)
    if (m) {
      const i = +m[1]
      if (i >= entry.pieces) continue
      const at = found.get(i)
      if (!at) { found.set(i, [{ data: m[2], s }]); have++ } else { if (at.every(c => c.data !== m[2])) at.push({ data: m[2], s }); continue }
      rows.push({ slot: s.slot, sig: s.signature, file: entry.name, action: `Piece ${i + 1}`, size: Math.min(PIECE, entry.body - i * PIECE), status: 'Read' })
      if (have % 40 === 0) { onProgress?.(have, entry.pieces, rows.slice()); await new Promise(r => setTimeout(r)) }
    } else if (/hf1 (seal|stop) /.test(text)) {
      const seal = text.includes('hf1 seal')
      rows.push({ slot: s.slot, sig: s.signature, file: entry.name, action: seal ? 'Seal' : 'Stop', size: null, status: 'Read' })
      entry.status = seal ? 'sealed' : 'stopped'
    }
  }
  if (!entry) throw new Error('This address holds no file entry.')
  onProgress?.(have, entry.pieces, rows.slice())
  if (have < entry.pieces) throw new Error(`Only ${have} of ${entry.pieces} pieces are on chain. The file was never finished, or this RPC does not keep its history.`)
  const build = async (pick: (c: { data: string; s: SigInfo }[]) => string) => {
    const body = new Uint8Array(entry!.body)
    for (let i = 0; i < entry!.pieces; i++) {
      const b = base64.decode(pick(found.get(i)!))
      if (b.length !== pieceAt(body, i).length) return null
      body.set(b, i * PIECE)
    }
    return hex(await sha256(body)) === entry!.hash ? body : null
  }
  let body = await build(c => c[0].data).catch(() => null)
  if (!body) {
    // Anyone can mention an address. Keep only pieces the file's own key signed.
    const total = [...found.values()].reduce((n, c) => n + c.length, 0)
    if (total > entry.pieces) {
      for (const [i, c] of found) if (c.length > 1) {
        const own = []
        for (const x of c) { const tx = await rpc.transaction(x.s.signature); if (tx && parseWire(base64.decode(tx.transaction[0])).payer === address) own.push(x) }
        if (own.length) found.set(i, own)
      }
      body = await build(c => c[0].data).catch(() => null)
    }
  }
  if (!body) throw new Error('The rebuilt bytes do not match the SHA-256 in the entry. The file was not opened.')
  return { entry, owner, body, rows }
}

export const unpack = async (e: Entry, body: Uint8Array) => (e.gz ? gunzip(body, Math.min(MAX_READ, e.size + 1)) : body)
