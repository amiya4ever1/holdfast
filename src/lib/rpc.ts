export class RpcError extends Error { constructor(message: string, readonly code?: number) { super(message) } }
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

/** Bytes that really crossed the wire, for the speed read-out in the status bar. */
export const traffic = { down: 0, up: 0 }

export interface SigInfo { signature: string; slot: number; err: unknown; memo: string | null; blockTime: number | null }

export class Rpc {
  private next = 0
  private nextSend = 0
  private id = 0
  latency = 0
  /** Milliseconds between two sends. Grows when the RPC says it is too fast. */
  private gap: number
  constructor(readonly url: string, readonly shared: boolean, readonly socket = url.replace(/^http/, 'ws')) { this.gap = shared ? 270 : 20 }
  /** Seconds one piece takes to write, give or take. */
  get pace() { return Math.max(0.04, (this.gap + 20) / 1000) }

  /** The public endpoints allow about 100 calls, 40 of one kind, per 10 seconds. */
  private async turn(send: boolean) {
    const now = Date.now()
    const at = Math.max(now, this.next, send ? this.nextSend : 0)
    this.next = at + (this.shared ? 110 : 8)
    if (send) this.nextSend = at + this.gap
    if (at > now) await sleep(at - now)
  }

  async call<T>(method: string, params: unknown[] = [], tries = 6): Promise<T> {
    const body = JSON.stringify({ jsonrpc: '2.0', id: ++this.id, method, params })
    for (let i = 0; ; i++) {
      await this.turn(method === 'sendTransaction')
      const t = performance.now()
      let status = 0
      try {
        const res = await fetch(this.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(25_000) })
        const text = await res.text()
        status = res.status
        this.latency = Math.round(performance.now() - t)
        traffic.up += body.length; traffic.down += text.length
        if (status !== 429 && status < 500) {
          let json
          try { json = JSON.parse(text) } catch { throw new RpcError(`The RPC answered with status ${status}`, status) }
          if (json.error) {
            if (json.error.code !== 429 && json.error.code !== -32005) throw new RpcError(json.error.message, json.error.code)
          } else return json.result
        }
      } catch (e) { if (e instanceof RpcError) throw e }
      if (status === 429 && method === 'sendTransaction') this.gap = Math.min(1500, Math.max(150, this.gap * 1.5))
      if (i + 1 >= tries) throw new RpcError(status === 429 ? 'The RPC is limiting this browser. Wait a minute, or set your own RPC in the network settings.' : 'Could not reach the Solana RPC.', status)
      await sleep(500 * 2 ** i + Math.random() * 300)
    }
  }

  balance = async (a: string) => (await this.call<{ value: number }>('getBalance', [a, { commitment: 'confirmed' }])).value
  blockhash = async () => (await this.call<{ value: { blockhash: string } }>('getLatestBlockhash', [{ commitment: 'confirmed' }])).value.blockhash
  rent = () => this.call<number>('getMinimumBalanceForRentExemption', [0])
  send = (wire64: string, skipPreflight = false) =>
    this.call<string>('sendTransaction', [wire64, { encoding: 'base64', skipPreflight, preflightCommitment: 'confirmed', maxRetries: 5 }])
  statuses = async (sigs: string[]) =>
    (await this.call<{ value: ({ slot: number; err: unknown; confirmationStatus: string } | null)[] }>('getSignatureStatuses', [sigs])).value
  signatures = (address: string, before?: string, limit = 1000) =>
    this.call<SigInfo[]>('getSignaturesForAddress', [address, { limit, commitment: 'confirmed', ...(before && { before }) }])
  transaction = (sig: string) =>
    this.call<{ slot: number; blockTime: number | null; transaction: [string, string]; meta: { err: unknown } | null } | null>('getTransaction',
      [sig, { encoding: 'base64', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }])

  /** Sends and waits. Sends again until the blockhash would have run out. */
  async confirm(wire64: string, sig: string, onSent?: () => void) {
    await this.send(wire64)
    onSent?.()
    const end = Date.now() + 80_000
    for (let n = 1; Date.now() < end; n++) {
      await sleep(this.shared ? 1200 : 400)
      const [s] = await this.statuses([sig])
      if (s?.err) throw new RpcError('Solana rejected the transaction: ' + JSON.stringify(s.err))
      if (s && s.confirmationStatus !== 'processed') return s.slot
      if (n % 5 === 0) await this.send(wire64, true).catch(() => {})
    }
    throw new RpcError('The transaction was not confirmed in time.')
  }
}
