/**
 * The site's own door to Mainnet. It passes a short list of calls on to the RPC in the
 * environment variable SOLANA_RPC_URL, so the key in that address never reaches a browser.
 * Without the variable it answers { ready: false } and the site says what is missing.
 */
const ALLOWED = new Set(['getBalance', 'getLatestBlockhash', 'getMinimumBalanceForRentExemption', 'getSignatureStatuses',
  'getSignaturesForAddress', 'getTransaction', 'sendTransaction', 'getGenesisHash', 'getEpochInfo', 'getRecentPerformanceSamples'])
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
const upstream = () => { const u = process.env.SOLANA_RPC_URL?.trim(); return u?.startsWith('https://') ? u : '' }

export const GET = () => json({ ready: !!upstream() })

export async function POST(request) {
  const url = upstream()
  if (!url) return json({ error: { code: -32000, message: 'This site has no Mainnet RPC yet.' } }, 503)
  // Only this site's own pages: the plan behind the key is limited.
  if (request.headers.get('sec-fetch-site') !== 'same-origin') return json({ error: { code: -32000, message: 'Not allowed from here.' } }, 403)
  const text = await request.text()
  let call
  try { call = JSON.parse(text) } catch { /* refused below */ }
  if (text.length > 20_000 || !call || Array.isArray(call) || !ALLOWED.has(call.method)) return json({ error: { code: -32601, message: 'This call is not offered here.' } }, 400)
  try {
    const { id, method, params } = call
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }), signal: AbortSignal.timeout(20_000) })
    if (res.status === 401 || res.status === 403) return json({ error: { code: -32000, message: 'The site’s Mainnet RPC refused its key.' } }, 400)
    return new Response(await res.text(), { status: res.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
  } catch { return json({ error: { code: -32000, message: 'The Mainnet RPC did not answer.' } }, 502) }
}
