/** Bundled files that go through the same cutting, joining and checking, but never touch a chain. */
import train from '../samples/night-train.mp4?url'
import bells from '../samples/harbour-bells.mp3?url'
import still from '../samples/still-water.webp?url'
import drift from '../samples/drift.html?raw'
import notes from '../samples/waybill.txt?raw'
import letter from '../samples/letter.txt?raw'
import { gzip, hashOf, hex, lock, sha256 } from './codec'
import { base64, concat } from './tx'
import { PIECE, piecesOf, type Entry, type LedgerRow } from './protocol'

export const SAMPLE_PASSWORD = 'last-wagon-at-dusk-42'
const text = (s: string) => async () => new TextEncoder().encode(s)
const asset = (url: string) => async () =>
  url.startsWith('data:') ? base64.decode(url.slice(url.indexOf(',') + 1)) : new Uint8Array(await (await fetch(url)).arrayBuffer())

export interface Sample { entry: Entry; body: Uint8Array }
let cache: Promise<Sample[]> | null = null
export const samples = () => cache ??= Promise.all(([
  ['night-train', 'Night train.mp4', 'video/mp4', asset(train)],
  ['drift', 'Drift.html', 'text/html', text(drift)],
  ['harbour-bells', 'Harbour bells.mp3', 'audio/mpeg', asset(bells)],
  ['still-water', 'Still water.webp', 'image/webp', asset(still)],
  ['waybill', 'Waybill.txt', 'text/plain', text(notes)],
  ['locked', 'Locked file', 'application/octet-stream', text(letter)],
] as const).map(async ([id, name, type, load]): Promise<Sample> => {
  const raw = await load()
  const locked = id === 'locked'
  const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer()), blob = new Blob([raw as BlobPart])
  let body: Uint8Array = raw, gz = false
  if (locked) body = await bytes(await lock(blob, 'Letter.txt', 'text/plain', SAMPLE_PASSWORD))
  else { const z = await bytes(await gzip(blob)); if (z.length < raw.length * 0.95) { body = z; gz = true } }
  return {
    body, entry: {
      address: 'sample-' + id, name, type, size: locked ? body.length : raw.length, body: body.length, pieces: piecesOf(body.length), hash: hex(await sha256(body)),
      gz, locked, status: 'sealed', slot: 0, time: null, openSig: '',
    },
  }
}))
export async function readSample(address: string) {
  const s = (await samples()).find(x => x.entry.address === address)
  if (!s) throw new Error('There is no such sample.')
  const rows: LedgerRow[] = [], parts: Uint8Array[] = []
  for (let i = 0; i < s.entry.pieces; i++) {
    const memo = base64.encode(s.body.subarray(i * PIECE, (i + 1) * PIECE)), piece = base64.decode(memo)
    parts.push(piece)
    rows.push({ slot: null, sig: hex(await sha256(piece)), file: s.entry.name, action: `Piece ${i + 1}`, size: piece.length, status: 'Joined', local: true })
  }
  const body = new Blob([concat(...parts) as BlobPart])
  if (await hashOf(body) !== s.entry.hash) throw new Error('The rebuilt bytes do not match.')
  return { entry: s.entry, owner: '', body, rows }
}
