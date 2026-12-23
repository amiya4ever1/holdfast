/** Any wallet that follows the Wallet Standard, plus a throw-away test wallet for Devnet. */
import { getWallets } from '@wallet-standard/app'
import type { Wallet, WalletAccount } from '@wallet-standard/base'
import * as ed from '@noble/ed25519'
import { addressOf, base58, concat, newKey } from './tx'
import { local } from './store'

export interface Connected { name: string; icon: string; address: string; test: boolean; sign: (wire: Uint8Array, chain: string) => Promise<Uint8Array>; disconnect: () => void }
type Feature = Record<string, (...a: any[]) => any>
const feature = (w: Wallet, k: string) => (w.features as Record<string, Feature>)[k]

const registry = getWallets()
export const usable = () => registry.get().filter(w =>
  w.chains.some(c => c.startsWith('solana:')) && feature(w, 'standard:connect') && feature(w, 'solana:signTransaction'))
export const onWallets = (f: () => void) => { const a = registry.on('register', f), b = registry.on('unregister', f); return () => { a(); b() } }

export async function connect(w: Wallet, onChange: (c: Connected | null) => void, silent = false): Promise<Connected | null> {
  const res = await feature(w, 'standard:connect').connect(silent ? { silent: true } : undefined)
  const accounts = () => (w.accounts.length ? w.accounts : res.accounts) as readonly WalletAccount[]
  const pick = () => accounts().find(a => a.chains.some(c => c.startsWith('solana:'))) ?? accounts()[0]
  if (!pick()) return null
  let off = () => {}
  const make = (account: WalletAccount): Connected => ({
    name: w.name, icon: w.icon, address: account.address, test: false,
    async sign(wire, chain) {
      const [out] = await feature(w, 'solana:signTransaction').signTransaction({ transaction: wire, account, chain })
      return new Uint8Array(out.signedTransaction)
    },
    disconnect() { off(); feature(w, 'standard:disconnect')?.disconnect?.() },
  })
  off = feature(w, 'standard:events')?.on?.('change', () => { const a = w.accounts[0]; onChange(a ? make(a) : null) }) ?? off
  return make(pick())
}

export async function testWallet(): Promise<Connected> {
  let saved = local.get('test-wallet', '')
  if (!saved) { saved = base58.encode((await newKey()).secret); local.set('test-wallet', saved) }
  const secret = base58.decode(saved)
  return {
    name: 'Test wallet', icon: '', address: await addressOf(secret), test: true,
    async sign(wire, chain) {
      if (chain !== 'solana:devnet') throw new Error('The test wallet only works on Devnet.')
      return concat(wire.slice(0, 1), await ed.signAsync(wire.slice(65), secret), wire.slice(65))
    },
    disconnect() {},
  }
}
