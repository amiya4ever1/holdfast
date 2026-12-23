import { sha256 as sha } from '@noble/hashes/sha2.js'
import { scratch } from './scratch'
import { concat } from './tx'
const te = new TextEncoder(), td = new TextDecoder()
const MB = 1 << 20
type Pair = ReadableWritablePair<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>
/*
 * Files can be hundreds of megabytes, so they stay on disk and pass through memory
 * a few megabytes at a time.
 */
export const part = async (b: Blob, from: number, to: number) => new Uint8Array(await b.slice(from, to).arrayBuffer())
export const hex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
export const sha256 = async (b: Uint8Array) => new Uint8Array(await crypto.subtle.digest('SHA-256', b as BufferSource))
export async function hashOf(b: Blob) {
  const h = sha.create()
  for (let at = 0; at < b.size; at += 4 * MB) h.update(await part(b, at, at + 4 * MB))
  return hex(h.digest())
}

async function pipe(b: Blob, s: CompressionStream | DecompressionStream, limit = Infinity) {
  const reader = b.stream().pipeThrough(s as unknown as Pair).getReader()
  const out = await scratch(Number.isFinite(limit) ? limit : b.size)
  let parts: Uint8Array<ArrayBuffer>[] = [], held = 0, n = 0
  const flush = async () => { if (held) await out.write(n - held, concat(...parts)); parts = []; held = 0 }
  for (;;) {
    const r = await reader.read()
    if (r.done) { await flush(); return out.blob(n) }
    n += r.value.length; held += r.value.length
    if (n > limit) { reader.cancel(); throw new Error('This file unpacks to more than it says it holds.') }
    parts.push(r.value)
    if (held > 4 * MB) await flush()
  }
}
export const gzip = (b: Blob) => pipe(b, new CompressionStream('gzip'))
/** Unpacks with a ceiling, so a tiny file cannot fill the memory of whoever opens it. */
export const gunzip = (b: Blob, limit: number) => pipe(b, new DecompressionStream('gzip'), limit)
/** The file packed, or null if packing would not make it smaller. Large files are tried on samples first. */
export async function pack(b: Blob) {
  const small = (z: Blob, of: Blob) => z.size < of.size * 0.95
  if (b.size > 16 * MB) {
    const tries = [0, .3, .6, .9].map(f => { const at = Math.floor(b.size * f); return b.slice(at, at + MB) })
    const packed = await Promise.all(tries.map(gzip))
    if (!small(new Blob(packed), new Blob(tries))) return null
  }
  const z = await gzip(b)
  return small(z, b) ? z : null
}

/*
 * A locked file:  "HFLOCK" 0 2 | salt 16 | nonce 7 | frames
 * The plain text is u16 length | {name,type} | bytes, cut into frames of 1 MiB. Each is sealed with
 * AES-256-GCM under the nonce 7 | u32 frame number | u8 last frame, so frames cannot be moved, dropped or cut off.
 * The key is PBKDF2-HMAC-SHA-256 of the password. The 31 bytes in front are authenticated with every frame.
 */
export const ROUNDS = 600_000
const MAGIC = Uint8Array.of(72, 70, 76, 79, 67, 75, 0, 2), HEAD = 31, SEAL = 16
async function keyOf(password: string, salt: Uint8Array) {
  const raw = await crypto.subtle.importKey('raw', te.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: ROUNDS }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
const frame = (head: Uint8Array, i: number, last: boolean) =>
  ({ name: 'AES-GCM', iv: concat(head.slice(24, HEAD), Uint8Array.of(i >>> 24, i >>> 16, i >>> 8, i, +last)) as BufferSource, additionalData: head as BufferSource })
const infoOf = (name: string, type: string) => te.encode(JSON.stringify({ name, type }))
export const lockedSize = (size: number, name: string, type: string) => {
  const n = 2 + infoOf(name, type).length + size
  return HEAD + n + SEAL * Math.ceil(n / MB)
}
export async function lock(file: Blob, name: string, type: string, password: string) {
  const head = concat(MAGIC, crypto.getRandomValues(new Uint8Array(23))), info = infoOf(name, type)
  const key = await keyOf(password, head.slice(8, 24))
  const plain = new Blob([concat(Uint8Array.of(info.length >> 8, info.length & 255), info) as BlobPart, file])
  const out = await scratch(plain.size), frames = Math.ceil(plain.size / MB)
  await out.write(0, head)
  for (let i = 0; i < frames; i++)
    await out.write(HEAD + i * (MB + SEAL), new Uint8Array(await crypto.subtle.encrypt(frame(head, i, i === frames - 1), key, await part(plain, i * MB, (i + 1) * MB))))
  return out.blob(HEAD + plain.size + SEAL * frames)
}
export async function unlock(body: Blob, password: string) {
  const head = await part(body, 0, HEAD), step = MB + SEAL, frames = Math.ceil((body.size - HEAD) / step)
  if (frames < 1 || MAGIC.some((b, i) => head[i] !== b)) throw new Error('This is not a locked file this reader knows.')
  const key = await keyOf(password, head.slice(8, 24)), out = await scratch(body.size)
  let name = '', type = '', size = 0
  for (let i = 0; i < frames; i++) {
    let plain: Uint8Array<ArrayBuffer>
    try { plain = new Uint8Array(await crypto.subtle.decrypt(frame(head, i, i === frames - 1), key, await part(body, HEAD + i * step, HEAD + (i + 1) * step))) }
    catch { throw new Error(i ? 'This locked file is damaged.' : 'That password does not open this file.') }
    if (!i) {
      const n = (plain[0] << 8) | plain[1], o = JSON.parse(td.decode(plain.slice(2, 2 + n)))
      name = String(o.name); type = String(o.type); plain = plain.slice(2 + n)
    }
    await out.write(size, plain); size += plain.length
  }
  return { name, type, file: await out.blob(size) }
}
const WORDS = 'amber anchor basin beacon birch brine cedar cliff cobalt coral cove current delta drift dune ember fathom fern ferry fjord flint gale glacier granite gull harbor heron inlet island jetty kelp lagoon lantern ledge limpet linen marsh meadow mussel narrow north oak ocean orbit otter pebble pier pine plume quartz quay reef ridge river saddle salt sand shale shell shoal silver slate sleet spruce squall stone storm summit surf swell tern thicket tide timber tundra umber valley violet walnut wave willow winter wren yarrow zephyr'.split(' ')
export function passphrase() {
  const pick = () => { let r; do r = crypto.getRandomValues(new Uint16Array(1))[0]; while (r >= 65536 - (65536 % WORDS.length)); return WORDS[r % WORDS.length] }
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 9000 + 1000
  return [...Array.from({ length: 7 }, pick), n].join('-')
}
