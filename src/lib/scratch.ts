/**
 * A place to put a file together. Small ones stay in memory. Large ones go to the browser's private
 * folder on disk, where they can be written in any order, and where nothing else can see them.
 */
const LARGE = 32_000_000
type Bytes = Uint8Array<ArrayBuffer>
export interface Scratch {
  write(at: number, bytes: Bytes): Promise<void>
  /** The first `size` bytes. More can be written afterwards, but only `blob` shows it. */
  blob(size: number): Promise<Blob>
}

export async function scratch(size: number): Promise<Scratch> {
  if (size > LARGE) try { return await onDisk() } catch { /* an older browser, or a private window */ }
  const parts = new Map<number, Bytes>()
  return {
    async write(at, bytes) {
      for (const [from, p] of parts) if (at >= from && at + bytes.length <= from + p.length) return p.set(bytes, at - from)
      parts.set(at, bytes)
    },
    blob: async n => new Blob([...parts].sort((a, b) => a[0] - b[0]).map(p => p[1])).slice(0, n),
  }
}
const folder = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('scratch', { create: true })
async function onDisk(): Promise<Scratch> {
  const file = await (await folder()).getFileHandle(`${Date.now()}-${crypto.randomUUID()}`, { create: true })
  let out: FileSystemWritableFileStream | null = await file.createWritable()
  return {
    async write(at, bytes) {
      out ??= await file.createWritable({ keepExistingData: true })
      try { await out.write({ type: 'write', position: at, data: bytes }) } catch { throw new Error('This browser has no room left for the file. Free some disk space and try again.') }
    },
    async blob(n) { await out?.close(); out = null; return (await file.getFile()).slice(0, n) },
  }
}
/** Clears what earlier visits left behind. */
export async function sweep() {
  try {
    const dir = await folder(), day = 86_400_000
    for await (const name of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) if (Date.now() - parseInt(name) > day) await dir.removeEntry(name).catch(() => {})
  } catch { /* nothing to clear */ }
}
