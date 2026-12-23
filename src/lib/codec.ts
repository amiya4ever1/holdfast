import { concat } from './tx'
const te = new TextEncoder(), td = new TextDecoder()

export const hex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
export const sha256 = async (b: Uint8Array) => new Uint8Array(await crypto.subtle.digest('SHA-256', b as BufferSource))

const pipe = async (b: Uint8Array, s: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(s as unknown as ReadableWritablePair<Uint8Array, Uint8Array>) as unknown as ReadableStream).arrayBuffer())
export const gzip = (b: Uint8Array) => pipe(b, new CompressionStream('gzip'))
/** Unpacks with a ceiling, so a tiny file cannot fill the memory of whoever opens it. */
export async function gunzip(b: Uint8Array, limit: number) {
  const reader = new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>).getReader()
  const parts: Uint8Array[] = []; let n = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return concat(...parts)
    n += value.length
    if (n > limit) { reader.cancel(); throw new Error('This file unpacks to more than it says it holds.') }
    parts.push(value)
  }
}

/*
 * A locked file:  "HFLOCK" 0 1 | salt 16 | nonce 12 | AES-256-GCM( u16 length | {name,type} | bytes )
 * The key is PBKDF2-HMAC-SHA-256 of the password. The 36 bytes in front are authenticated too.
 */
export const ROUNDS = 600_000
const MAGIC = Uint8Array.of(72, 70, 76, 79, 67, 75, 0, 1)
async function keyOf(password: string, salt: Uint8Array) {
  const raw = await crypto.subtle.importKey('raw', te.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: ROUNDS }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
export async function lock(bytes: Uint8Array, name: string, type: string, password: string) {
  const head = concat(MAGIC, crypto.getRandomValues(new Uint8Array(28)))
  const info = te.encode(JSON.stringify({ name, type }))
  const key = await keyOf(password, head.slice(8, 24))
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: head.slice(24, 36), additionalData: head }, key,
    concat(Uint8Array.of(info.length >> 8, info.length & 255), info, bytes) as BufferSource)
  return concat(head, new Uint8Array(sealed))
}
export async function unlock(body: Uint8Array, password: string) {
  if (body.length < 54 || MAGIC.some((b, i) => body[i] !== b)) throw new Error('This is not a locked file this reader knows.')
  const head = body.slice(0, 36)
  let plain: Uint8Array
  try {
    plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: head.slice(24, 36), additionalData: head }, await keyOf(password, head.slice(8, 24)), body.slice(36) as BufferSource))
  } catch { throw new Error('That password does not open this file.') }
  const n = (plain[0] << 8) | plain[1]
  const { name, type } = JSON.parse(td.decode(plain.slice(2, 2 + n)))
  return { name: String(name), type: String(type), bytes: plain.slice(2 + n) }
}
const WORDS = 'amber anchor basin beacon birch brine cedar cliff cobalt coral cove current delta drift dune ember fathom fern ferry fjord flint gale glacier granite gull harbor heron inlet island jetty kelp lagoon lantern ledge limpet linen marsh meadow mussel narrow north oak ocean orbit otter pebble pier pine plume quartz quay reef ridge river saddle salt sand shale shell shoal silver slate sleet spruce squall stone storm summit surf swell tern thicket tide timber tundra umber valley violet walnut wave willow winter wren yarrow zephyr'.split(' ')
export function passphrase() {
  const pick = () => { let r; do r = crypto.getRandomValues(new Uint16Array(1))[0]; while (r >= 65536 - (65536 % WORDS.length)); return WORDS[r % WORDS.length] }
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 9000 + 1000
  return [...Array.from({ length: 7 }, pick), n].join('-')
}
