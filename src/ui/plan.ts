import { useEffect, useState } from 'react'
import { clusters, MAX_FILE, PRIORITY } from '../brand'
import { message, rpc, useApp } from '../state'
import { lockedSize, pack } from '../lib/codec'
import { guessType, size } from '../lib/kinds'
import { cleanName, piecesOf } from '../lib/protocol'
import { quote } from '../lib/writer'

export interface Plan { body: number; pieces: number; packed: Blob | null }
/** Works out, from the real bytes and the network's own rates, what writing a file takes. */
export function usePlan(file: File | null, name: string, locked = false) {
  const { cluster, customRpc, relay } = useApp(s => s)
  const [plan, setPlan] = useState<Plan | null>(null), [rent, setRent] = useState(0), [error, setError] = useState('')
  const shared = !customRpc[cluster] && clusters[cluster].publicRpc
  useEffect(() => { let live = true; setRent(0); rpc().rent().then(r => live && setRent(r), e => live && setError(message(e))); return () => { live = false } }, [cluster, customRpc, relay])
  useEffect(() => {
    setPlan(null); setError('')
    if (!file) return
    if (file.size === 0) return setError('This file is empty.')
    if (file.size > MAX_FILE) return setError(`This file is ${size(file.size)}. The limit is ${size(MAX_FILE)}.`)
    if (locked) { const n = lockedSize(file.size, cleanName(name), guessType(file)); return setPlan({ body: n, pieces: piecesOf(n), packed: null }) }
    let live = true
    pack(file).then(packed => { const n = packed?.size ?? file.size; if (live) setPlan({ body: n, pieces: piecesOf(n), packed }) }, e => live && setError(message(e)))
    return () => { live = false }
  }, [file, locked, locked ? name : ''])
  return { plan, rent, error, shared, price: plan && rent ? quote(plan.pieces, rent, PRIORITY) : null, seconds: plan ? plan.pieces * rpc().pace + 5 : 0 }
}
