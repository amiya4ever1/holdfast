/** Writes a file into transactions. The owner signs once; the file's own key does the rest. */
import { base64, budget, compileMessage, memo, signatureOf, signed, transfer, unsigned } from './tx'
import { part } from './codec'
import { endMemo, FEE, memoOf, openMemo, PIECE, pieceMemo, UNITS, type Entry, type LedgerRow } from './protocol'
import { RpcError, type Rpc } from './rpc'
import { jobsDb } from './store'
import type { ClusterId } from '../brand'

export type Draft = Pick<Entry, 'name' | 'type' | 'size' | 'body' | 'pieces' | 'hash' | 'gz' | 'locked'>
export interface Job extends Draft {
  id: string; cluster: ClusterId; owner: string; secret: Uint8Array
  /** The bytes to write. Kept apart from the job in the browser's storage. */
  data?: Blob
  openSig: string; openSlot: number | null
  /** One bit per confirmed piece, how many there are, and the latest of them. */
  mark: Uint8Array; count: number; recent: LedgerRow[]
  endSig: string
  state: 'funding' | 'writing' | 'paused' | 'sealed' | 'stopped'
  priority: number; created: number; error: string
}
export const has = (j: Job, i: number) => (j.mark[i >> 3] >> (i & 7) & 1) === 1
function confirm(j: Job, i: number, sig: string, slot: number) {
  if (has(j, i)) return
  j.mark[i >> 3] |= 1 << (i & 7); j.count++
  j.recent = [...j.recent.slice(-199), { slot, sig, file: j.name, action: `Piece ${i + 1}`, size: Math.min(PIECE, j.body - i * PIECE), status: 'Confirmed' }]
}
export interface Quote { fees: number; held: number; total: number }
const feeOf = (priority: number) => FEE + Math.ceil(priority * UNITS / 1e6)
export function quote(pieces: number, rent: number, priority: number): Quote {
  // Network fees for open, pieces and seal. The rest is held for repeats and comes back at the seal.
  const each = feeOf(priority)
  const fees = (pieces + 1) * each + FEE
  const held = rent + (Math.ceil(pieces * 0.05) + 3) * each
  return { fees, held, total: fees + held }
}
const ixs = (priority: number) => budget(UNITS, priority)

export type SignTx = (wire: Uint8Array) => Promise<Uint8Array>

/** The one transaction the owner is asked to sign. */
export async function fund(rpc: Rpc, directory: string, job: Job, sign: SignTx) {
  const rent = await rpc.rent()
  const q = quote(job.pieces, rent, job.priority)
  // An account may be empty or hold the minimum, nothing in between.
  if (await rpc.balance(job.owner) < q.total + rent) throw new RpcError('This wallet does not hold enough SOL for the file.')
  const message = compileMessage(job.owner, await rpc.blockhash(), [
    ...ixs(job.priority),
    transfer(job.owner, job.id, q.total - feeOf(job.priority)),
    transfer(job.owner, directory, 0),
    memo(openMemo({ ...job, address: job.id })),
  ])
  // Keep the file and its key before any money can move to it.
  await jobsDb.putBody(job.id, job.data!)
  job.data = await jobsDb.body(job.id)
  await jobsDb.put(job)
  let wire: Uint8Array
  try { wire = await sign(unsigned(message)) } catch (e) { await jobsDb.del(job.id); throw e }
  job.openSig = signatureOf(wire)
  await jobsDb.put(job)
  job.openSlot = await rpc.confirm(base64.encode(wire), job.openSig)
  job.state = 'writing'
  await jobsDb.put(job)
}

const running = new Set<string>()
export async function write(rpc: Rpc, directory: string, job: Job, changed: () => void, stop: () => boolean) {
  if (running.has(job.id)) return
  running.add(job.id)
  try {
    if (navigator.locks) await navigator.locks.request('hf:' + job.id, { ifAvailable: true }, async l => {
      if (!l) throw new Error('This file is being written in another tab.')
      await loop(rpc, directory, job, changed, stop)
    })
    else await loop(rpc, directory, job, changed, stop)
  } catch (e) {
    job.state = 'paused'; job.error = (e as Error).message
    await jobsDb.put(job).catch(() => {}); changed()
  } finally { running.delete(job.id) }
}

async function loop(rpc: Rpc, directory: string, job: Job, changed: () => void, stop: () => boolean) {
  if (job.state === 'funding') {
    // The page was closed while the payment was on its way.
    const [s] = await rpc.statuses([job.openSig])
    if (!s && !await rpc.balance(job.id)) throw new Error('The payment never reached the chain. Nothing was spent.')
    job.openSlot = s?.slot ?? null
  }
  job.state = 'writing'; job.error = ''; changed()
  const flight = new Map<number, { sig: string; wire: string; at: number; sent: number }>()
  job.data ??= await jobsDb.body(job.id)
  if (!job.data) throw new Error('This browser no longer has the file. You can stop it and take back the rest.')
  // Pieces sent just before the page closed may have landed since. Paying for them twice could empty the file's address.
  for (const s of await rpc.signatures(job.id, undefined, 400)) {
    const m = !s.err && (await memoOf(rpc, s)).match(/hf1 p (\d+) /)
    if (m && +m[1] < job.pieces) confirm(job, +m[1], s.signature, s.slot)
  }
  const again: number[] = []
  let next = 0
  const more = () => { while (next < job.pieces && has(job, next)) next++; return again.length > 0 || next < job.pieces }
  // Read ahead, so that not every piece is a trip to the disk.
  let ahead = new Uint8Array(), from = -1
  const piece = async (i: number) => {
    const at = i * PIECE
    if (from < 0 || at < from || at >= from + ahead.length) { from = at; ahead = await part(job.data!, at, at + PIECE * 1024) }
    return ahead.subarray(at - from, at - from + PIECE)
  }
  let hash = '', hashAt = 0, sent = 0, savedAt = 0
  const width = rpc.shared ? 40 : 160

  while (more() || flight.size) {
    if (stop()) { job.state = 'paused'; await jobsDb.put(job); changed(); return }
    if (Date.now() - hashAt > 30_000) { hash = await rpc.blockhash(); hashAt = Date.now() }
    const batch: Promise<void>[] = []
    while (more() && flight.size < width && batch.length < (rpc.shared ? 10 : 40)) {
      const i = again.pop() ?? next++
      const tx = await signed(compileMessage(job.id, hash, [...ixs(job.priority), memo(pieceMemo(i, await piece(i)))]), job.secret)
      const wire = base64.encode(tx.wire)
      flight.set(i, { sig: tx.signature, wire, at: Date.now(), sent: Date.now() })
      batch.push(rpc.send(wire, sent++ > 0).then(() => {}, e => {
        flight.delete(i); again.push(i)
        if (/blockhash/i.test(e.message)) hashAt = 0; else throw e
      }))
    }
    const failed = (await Promise.allSettled(batch)).find(r => r.status === 'rejected')
    if (failed) throw (failed as PromiseRejectedResult).reason
    if (!more() || flight.size >= width) await new Promise(r => setTimeout(r, rpc.shared ? 900 : 350))
    const waiting = [...flight].slice(0, 256)
    if (waiting.length) {
      const states = await rpc.statuses(waiting.map(([, f]) => f.sig))
      waiting.forEach(([i, f], n) => {
        const s = states[n]
        if (s?.err) throw new RpcError('Solana rejected a piece: ' + JSON.stringify(s.err))
        if (s && s.confirmationStatus !== 'processed') { confirm(job, i, f.sig, s.slot); flight.delete(i) }
        // Its blockhash has run out by now, so it can no longer land.
        else if (Date.now() - f.at > 100_000) { flight.delete(i); again.push(i) }
      })
      // Leaders drop transactions. The same signed bytes can be sent again without paying twice.
      const late = [...flight.values()].filter(f => Date.now() - f.sent > 6000).slice(0, rpc.shared ? 8 : 40)
      await Promise.allSettled(late.map(f => { f.sent = Date.now(); return rpc.send(f.wire, true) }))
      if (Date.now() - savedAt > 1500) { savedAt = Date.now(); await jobsDb.put(job) }
      changed()
    }
  }
  await end(rpc, directory, job, 'seal')
  changed()
}

/** Seals or gives up a file, and sends everything that is left back to the owner. */
export async function end(rpc: Rpc, directory: string, job: Job, kind: 'seal' | 'stop') {
  const left = await rpc.balance(job.id)
  const fee = feeOf(job.priority)
  if (left < fee) {
    if (kind === 'seal' && !job.endSig) throw new Error('There is not enough SOL left at the file’s address to seal it.')
    job.state = kind === 'seal' ? 'sealed' : 'stopped'
  } else {
    const message = compileMessage(job.id, await rpc.blockhash(), [
      ...ixs(job.priority), transfer(job.id, directory, 0), transfer(job.id, job.owner, left - fee), memo(endMemo(kind, job.id, job.hash)),
    ])
    const tx = await signed(message, job.secret)
    job.endSig = tx.signature
    await jobsDb.put(job)
    await rpc.confirm(base64.encode(tx.wire), tx.signature)
    job.state = kind === 'seal' ? 'sealed' : 'stopped'
  }
  await jobsDb.put(job)
}
