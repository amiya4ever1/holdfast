const P: Record<string, string> = {
  publish: 'M10 13V3M6 7l4-4 4 4M3 12v5h14v-5', link: 'M8.5 11.5l3-3M9 6l1.5-1.5a3.2 3.2 0 014.5 4.5L13.500 10.500M11 14l-1.500 1.500A3.200 3.200 0 015 11l1.500-1.500',
  open: 'M6 4l10 6-10 6z', download: 'M10 3v10M6 9l4 4 4-4M3 17h14', refresh: 'M16.300 11.500A6.500 6.500 0 1115.200 6M15.700 2.800V6.500H12', hash: 'M8 3L6 17M14 3l-2 14M4 7.500h13M3 12.500h13', search: 'M9 15A6 6 0 109 3a6 6 0 000 12zM13.500 13.500L17 17',
  wallet: 'M3 6h12a2 2 0 012 2v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h9M13.500 11.500h.01', pane: 'M3 4h14v12H3zM3 11h14', film: 'M3 4h14v12H3zM7 4v12M13 4v12M3 8h4M3 12h4M13 8h4M13 12h4',
  audio: 'M7 15V5l9-2v10M7 15a2 2 0 11-4 0 2 2 0 014 0zM16 13a2 2 0 11-4 0 2 2 0 014 0z', image: 'M3 4h14v12H3zM3 13l4-4 4 4 2-2 4 4M13 7.500h.01', page: 'M3 4h14v12H3zM3 7.500h14M5.500 5.800h.01',
  document: 'M5 2.500h7l3.500 3.500v11.500H5zM12 2.500V6h3.500M7.500 10h5M7.500 13h5', archive: 'M3 4h14v4H3zM4.500 8v8.500h11V8M8.500 11h3', locked: 'M4.500 9h11v8h-11zM7 9V6.500a3 3 0 016 0V9M10 12v2', other: 'M5 2.500h7l3.500 3.500v11.500H5zM12 2.500V6h3.500',
  all: 'M3 5h14M3 10h14M3 15h14', writing: 'M10 16V4M5 9l5-5 5 5', chain: 'M4 10.500l4 4 8-9', sample: 'M8 3h4M9 3v5l-4.500 8h11L11 8V3', folder: 'M2.500 5h5l2 2h8v9h-15z', plus: 'M10 4v12M4 10h12', help: 'M10 17a7 7 0 100-14 7 7 0 000 14zM8 8a2 2 0 113 1.700c-.7.4-1 .8-1 1.600M10 13.700h.01', book: 'M10 5C8 3.500 5.500 3.500 3 4v12c2.500-.5 5-.5 7 1 2-1.500 4.500-1.500 7-1V4c-2.500-.5-5-.5-7 1zM10 5v12',
  close: 'M5 5l10 10M15 5L5 15', copy: 'M7 7h10v10H7zM13 7V3H3v10h4', out: 'M8 4H4v12h12v-4M11 3h6v6M17 3l-8 8', menu: 'M3 5.500h14M3 10h14M3 14.500h14', down: 'M5 8l5 5 5-5', pause: 'M7 4v12M13 4v12', network: 'M2 11h3l2-6 4 11 3-8 1.500 3H18', settings: 'M4 6h7M15 6h1M4 14h1M9 14h7M13 8a2 2 0 100-4 2 2 0 000 4zM7 16a2 2 0 100-4 2 2 0 000 4z', hide: 'M3 3l14 14M8 5.300C13.500 4 17 10 17 10s-.8 1.500-2.300 2.800M5.300 7.200C3.800 8.500 3 10 3 10s3 5.500 8 4.800', trash: 'M4 6h12M8 6V3.500h4V6M5.500 6l.8 11h7.400l.8-11',
}
export const Icon = ({ n, s = 16 }: { n: string; s?: number }) => (
  <svg className="icon" width={s} height={s} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={P[n] ?? P.other} /></svg>
)
/** The mark: a strand of kelp gripping a block. Replace this one component for a new logo. */
export const Logo = ({ s = 26 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
    <rect x="8" y="17" width="16" height="13" rx="1.500" fill="var(--logo-block)" />
    <g fill="none" stroke="var(--kelp)" strokeWidth="2.600" strokeLinecap="round">
      <path d="M16 15C16 10 13 8 16 2" /><path d="M16 14.500C11 15 5.500 17.500 5.500 26" /><path d="M16 14.500C21 15 26.500 17.500 26.500 26" /><path d="M16 14.500V25" />
    </g>
    <path d="M16.200 9.500c3-3.800 6.500-3.500 9-2.200-2.200 2.600-5.800 4-9 2.200z" fill="var(--kelp)" />
  </svg>
)
