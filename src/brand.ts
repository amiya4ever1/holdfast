/**
 * Everything that makes this site "yours" lives in this file and in
 * src/theme.css. Change the name, logo and colours there; no other file
 * needs to be touched for a rebrand.
 */
export const brand = {
  name: 'Holdfast',
  tagline: 'Files that hold on to Solana',
  /** Shown in Help and in link previews. Leave a value empty to hide it. */
  links: { x: '', telegram: '', github: '', reportEmail: '' },
  /** Optional project token. The panel stays hidden until an address is set. */
  token: { symbol: '', mint: '', url: '' },
  /**
   * The public directory is every transaction that mentions one address. The
   * address is the SHA-256 of this text, so nobody holds a key for it.
   * CHANGE IT BEFORE LAUNCH, and never after: a new text is a new directory.
   */
  directorySeed: 'holdfast:directory:v1',
  /** File addresses the operator does not want listed on this site. */
  hidden: [] as string[],
  /**
   * The file played at the top of the library. Leave empty to use the bundled
   * sample; set it to a published file to play it from the chain.
   */
  hero: { cluster: 'devnet' as 'devnet' | 'mainnet', address: '' },
} as const

export type ClusterId = 'devnet' | 'mainnet'

export const clusters: Record<ClusterId, {
  label: string; rpc: string; genesis: string; chain: `solana:${string}`; explorer: string; publicRpc: boolean
}> = {
  devnet: {
    label: 'Devnet', rpc: 'https://api.devnet.solana.com',
    genesis: 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG', chain: 'solana:devnet', explorer: '?cluster=devnet', publicRpc: true,
  },
  mainnet: {
    label: 'Mainnet', rpc: 'https://solana-rpc.publicnode.com',
    genesis: '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d', chain: 'solana:mainnet', explorer: '', publicRpc: true,
  },
}
/** Largest file accepted: on the shared public RPC, and on an RPC of your own. */
export const MAX_PUBLIC = 2_000_000
export const MAX_CUSTOM = 25_000_000
