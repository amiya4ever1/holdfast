/**
 * Everything that makes this site "yours" lives in this file and in
 * src/theme.css. Change the name, logo and colours there; no other file
 * needs to be touched for a rebrand.
 */
export const brand = {
  name: 'Holdfast',
  tagline: 'Files that ride on Solana',
  /** Shown at the top and foot of the site. Leave a value empty to hide it. */
  links: { x: 'https://x.com/tryholdfastsol', telegram: '', github: '', reportEmail: '' },
  /** Optional project token, shown on the home page and at the foot. Hidden while the address is empty. */
  token: { symbol: '', mint: '9heuurTL2692NwwNSxdCxoFfZVXX3EKm7vE9DzYBpump', url: '' },
  /**
   * The public directory is every transaction that mentions one address. The
   * address is the SHA-256 of this text, so nobody holds a key for it.
   * CHANGE IT BEFORE LAUNCH, and never after: a new text is a new directory.
   */
  directorySeed: 'holdfast:directory:v1',
  /** File addresses the operator does not want listed on this site. */
  hidden: [] as string[],
} as const

export type ClusterId = 'mainnet'

export const clusters: Record<ClusterId, {
  label: string; rpc: string; /** Keeps old transactions, so files can be read back from it. */ keeps: boolean; genesis: string; chain: `solana:${string}`; explorer: string; publicRpc: boolean
}> = {
  mainnet: {
    label: 'Mainnet', rpc: 'https://solana-rpc.publicnode.com', keeps: false,
    genesis: '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d', chain: 'solana:mainnet', explorer: '', publicRpc: true,
  },
}
/** The site's own Mainnet RPC, see api/rpc.js. Used when it says it is ready. */
export const RELAY = './api/rpc'
/** Largest file accepted, in bytes. */
export const MAX_FILE = 500_000_000
/** Files above this are fetched only when the visitor asks, because that takes a while. */
export const ASK_ABOVE = 20_000_000
/** What is offered to validators per compute unit, in millionths of a lamport, so that pieces land quickly. */
export const PRIORITY = 5_000
