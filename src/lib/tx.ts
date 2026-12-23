/** A small, dependency-light builder for the few legacy Solana transactions we need. */
import * as ed from '@noble/ed25519'
import { base58, base64 } from '@scure/base'

export type Key = string
export const SYSTEM: Key = '11111111111111111111111111111111'
export const MEMO: Key = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'
export const BUDGET: Key = 'ComputeBudget111111111111111111111111111111'

export interface Ix { program: Key; accounts: { key: Key; signer?: boolean; writable?: boolean }[]; data: Uint8Array }

const enc = new TextEncoder()
export const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}
const shortVec = (n: number) => {
  const out: number[] = []
  do { let b = n & 0x7f; n >>= 7; if (n) b |= 0x80; out.push(b) } while (n)
  return Uint8Array.from(out)
}

export const transfer = (from: Key, to: Key, lamports: number): Ix => {
  const data = new Uint8Array(12); const v = new DataView(data.buffer)
  v.setUint32(0, 2, true); v.setBigUint64(4, BigInt(lamports), true)
  return { program: SYSTEM, accounts: [{ key: from, signer: true, writable: true }, { key: to, writable: true }], data }
}
export const memo = (text: string): Ix => ({ program: MEMO, accounts: [], data: enc.encode(text) })
export const budget = (units: number, microLamports: number): Ix[] => {
  const a = new Uint8Array(5); a[0] = 2; new DataView(a.buffer).setUint32(1, units, true)
  const b = new Uint8Array(9); b[0] = 3; new DataView(b.buffer).setBigUint64(1, BigInt(microLamports), true)
  const limit = { program: BUDGET, accounts: [], data: a }
  return microLamports ? [limit, { program: BUDGET, accounts: [], data: b }] : [limit]
}

export function compileMessage(payer: Key, blockhash: string, ixs: Ix[]) {
  const metas = new Map<Key, { s: boolean; w: boolean }>([[payer, { s: true, w: true }]])
  const touch = (k: Key, s = false, w = false) => { const m = metas.get(k); if (m) { m.s ||= s; m.w ||= w } else metas.set(k, { s, w }) }
  for (const ix of ixs) for (const a of ix.accounts) touch(a.key, a.signer, a.writable)
  for (const ix of ixs) touch(ix.program)
  const rank = (m: { s: boolean; w: boolean }) => (m.s ? 0 : 2) + (m.w ? 0 : 1)
  const keys = [...metas].sort((a, b) => rank(a[1]) - rank(b[1]))
  const index = new Map(keys.map(([k], i) => [k, i]))
  const count = (f: (m: { s: boolean; w: boolean }) => boolean) => keys.filter(([, m]) => f(m)).length
  return concat(
    Uint8Array.of(count(m => m.s), count(m => m.s && !m.w), count(m => !m.s && !m.w)),
    shortVec(keys.length), ...keys.map(([k]) => base58.decode(k)), base58.decode(blockhash), shortVec(ixs.length),
    ...ixs.flatMap(ix => [
      Uint8Array.of(index.get(ix.program)!), shortVec(ix.accounts.length),
      Uint8Array.from(ix.accounts.map(a => index.get(a.key)!)), shortVec(ix.data.length), ix.data,
    ]),
  )
}
/** A transaction with one empty signature, ready for a wallet. */
export const unsigned = (message: Uint8Array) => concat(Uint8Array.of(1), new Uint8Array(64), message)
export async function signed(message: Uint8Array, secret: Uint8Array) {
  const sig = await ed.signAsync(message, secret)
  return { wire: concat(Uint8Array.of(1), sig, message), signature: base58.encode(sig) }
}
export const signatureOf = (wire: Uint8Array) => base58.encode(wire.slice(1, 65))
export async function newKey() {
  const secret = crypto.getRandomValues(new Uint8Array(32))
  return { secret, address: base58.encode(await ed.getPublicKeyAsync(secret)) }
}
export const addressOf = async (secret: Uint8Array) => base58.encode(await ed.getPublicKeyAsync(secret))
export const isAddress = (s: string) => { try { return base58.decode(s).length === 32 } catch { return false } }

/** Reads fee payer and memo texts out of a wire transaction (legacy or v0). */
export function parseWire(wire: Uint8Array) {
  let at = 0
  const len = () => { let n = 0, shift = 0, b; do { b = wire[at++]; n |= (b & 0x7f) << shift; shift += 7 } while (b & 0x80); return n }
  // len() moves the cursor itself, so its result must be read before the cursor is.
  const skip = (n: number) => { at += n }
  skip(len() * 64)
  if (wire[at] & 0x80) at++
  at += 3
  const keys: Key[] = []
  for (let n = len(); n > 0; n--) { keys.push(base58.encode(wire.slice(at, at + 32))); at += 32 }
  at += 32
  const memos: string[] = []
  for (let n = len(); n > 0; n--) {
    const program = keys[wire[at++]]
    skip(len())
    const size = len()
    if (program === MEMO) memos.push(new TextDecoder().decode(wire.slice(at, at + size)))
    at += size
  }
  return { payer: keys[0], keys, memos }
}
export { base58, base64 }
