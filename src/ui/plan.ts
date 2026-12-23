import { useEffect, useState } from 'react'
import { clusters, MAX_CUSTOM, MAX_PUBLIC } from '../brand'
import { message, rpc, useApp } from '../state'
import { gzip } from '../lib/codec'
import { guessType, size } from '../lib/kinds'
import { cleanName, piecesOf } from '../lib/protocol'
import { quote } from '../lib/writer'

export interface Plan { body: number; pieces: number; gz: boolean }
/** Works out, from the real bytes and the network's own rates, what writing a file takes. */
export function usePlan(file: File | null, name: string, locked = false) {
  const { cluster, customRpc, relay } = useApp(s => s)
  const [plan, setPlan] = useState<Plan | null>(null), [rent, setRent] = useState(0), [error, setError] = useState('')
  const shared = !customRpc[cluster] && clusters[cluster].publicRpc, max = shared ? MAX_PUBLIC : MAX_CUSTOM, priority = cluster === 'mainnet' ? 5_000 : 0
  useEffect(() => { let live = true; setRent(0); rpc().rent().then(r => live && setRent(r), e => live && setError(message(e))); return () => { live = false } }, [cluster, customRpc, relay])
  useEffect(() => {
    setPlan(null); setError('')
    if (!file) return
    let live = true
    if (file.size === 0) return setError('This file is empty.')
    if (file.size > max) return setError(`This file is ${size(file.size)}. The limit here is ${size(max)}.`)
    ;(async () => {
      const raw = new Uint8Array(await file.arrayBuffer())
      if (locked) { const n = raw.length + 54 + new TextEncoder().encode(JSON.stringify({ name: cleanName(name), type: guessType(file) })).length; if (live) setPlan({ body: n, pieces: piecesOf(n), gz: false }); return }
      const z = await gzip(raw), gz = z.length < raw.length * 0.95, n = gz ? z.length : raw.length
      if (live) setPlan({ body: n, pieces: piecesOf(n), gz })
    })().catch(e => live && setError(message(e)))
    return () => { live = false }
  }, [file, locked, max, locked ? name : ''])
  return { plan, rent, error, max, shared, priority, price: plan && rent ? quote(plan.pieces, rent, priority) : null, seconds: plan ? plan.pieces * rpc().pace + 5 : 0 }
}
