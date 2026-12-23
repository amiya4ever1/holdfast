/** Browser storage that never throws: private windows and sandboxed frames may refuse it. */
export const local = {
  get<T>(k: string, fallback: T): T { try { const v = localStorage.getItem('hf:' + k); return v == null ? fallback : JSON.parse(v) } catch { return fallback } },
  set(k: string, v: unknown) { try { localStorage.setItem('hf:' + k, JSON.stringify(v)); return true } catch { return false } },
}
let db: Promise<IDBDatabase> | null = null
const open = () => db ??= new Promise((ok, no) => {
  const r = indexedDB.open('holdfast', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('jobs', { keyPath: 'id' })
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error)
})
const run = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
  const d = await open()
  return new Promise<T>((ok, no) => { const t = d.transaction('jobs', mode); const r = f(t.objectStore('jobs')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error) })
}
export const jobsDb = {
  all: <T>() => run<T[]>('readonly', s => s.getAll() as IDBRequest<T[]>),
  put: (j: unknown) => run('readwrite', s => s.put(j)),
  del: (id: string) => run('readwrite', s => s.delete(id)),
}
