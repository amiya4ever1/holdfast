/** Browser storage that never throws: private windows and sandboxed frames may refuse it. */
export const local = {
  get<T>(k: string, fallback: T): T { try { const v = localStorage.getItem('hf:' + k); return v == null ? fallback : JSON.parse(v) } catch { return fallback } },
  set(k: string, v: unknown) { try { localStorage.setItem('hf:' + k, JSON.stringify(v)); return true } catch { return false } },
}
let db: Promise<IDBDatabase> | null = null
const open = () => db ??= new Promise((ok, no) => {
  const r = indexedDB.open('holdfast', 2)
  r.onupgradeneeded = () => {
    if (!r.result.objectStoreNames.contains('jobs')) r.result.createObjectStore('jobs', { keyPath: 'id' })
    if (!r.result.objectStoreNames.contains('bodies')) r.result.createObjectStore('bodies')
  }
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error)
  r.onblocked = () => no(new Error('Close the other tabs of this site, then reload this one.'))
})
const run = async <T>(store: 'jobs' | 'bodies', mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
  const d = await open()
  return new Promise<T>((ok, no) => { const t = d.transaction(store, mode); const r = f(t.objectStore(store)); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error) })
}
/** Files on their way. The bytes are stored once, beside the job, which is saved again and again. */
export const jobsDb = {
  all: <T>() => run<T[]>('jobs', 'readonly', s => s.getAll() as IDBRequest<T[]>),
  put: ({ data: _, ...job }: { id: string; data?: Blob }) => run('jobs', 'readwrite', s => s.put(job)),
  del: async (id: string) => { await run('jobs', 'readwrite', s => s.delete(id)); await run('bodies', 'readwrite', s => s.delete(id)) },
  body: (id: string) => run<Blob | undefined>('bodies', 'readonly', s => s.get(id)),
  putBody: async (id: string, b: Blob) => {
    try { await run('bodies', 'readwrite', s => s.put(b, id)) }
    catch { throw new Error('This browser has no room to keep the file while it is written. Free some disk space and try again.') }
  },
}
