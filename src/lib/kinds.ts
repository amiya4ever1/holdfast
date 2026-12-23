export type Kind = 'video' | 'audio' | 'image' | 'page' | 'document' | 'archive' | 'locked' | 'other'
export const kindNames: Record<Kind, string> = { video: 'Video', audio: 'Audio', image: 'Images', page: 'Games & pages', document: 'Documents', archive: 'Archives', locked: 'Locked', other: 'Other' }
export function kindOf(type: string, name = '', locked = false): Kind {
  if (locked) return 'locked'
  const ext = name.toLowerCase().split('.').pop()!
  if (type === 'text/html' || /^html?$/.test(ext)) return 'page'
  if (type.startsWith('video/')) return 'video'
  if (type.startsWith('audio/')) return 'audio'
  if (type.startsWith('image/')) return 'image'
  if (type.startsWith('text/') || type === 'application/pdf' || type === 'application/json' || /^(pdf|txt|md|csv|json|docx?|epub)$/.test(ext)) return 'document'
  if (/zip|tar|gzip|7z|rar|bzip/.test(type) || /^(zip|gz|7z|rar|tar|bz2)$/.test(ext)) return 'archive'
  return 'other'
}
export const guessType = (f: File) => f.type || ({ md: 'text/markdown', txt: 'text/plain', html: 'text/html', svg: 'image/svg+xml', json: 'application/json' } as Record<string, string>)[f.name.split('.').pop()!.toLowerCase()] || 'application/octet-stream'
export const size = (n: number) => {
  if (n < 1000) return `${n} B`
  const u = ['kB', 'MB', 'GB']; let i = -1
  do { n /= 1000; i++ } while (n >= 999.5 && i < 2)
  return `${n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2)} ${u[i]}`
}
export const sol = (lamports: number) => (lamports / 1e9).toFixed(6).replace(/(\.\d{4}\d*?)0+$/, '$1')
export const short = (s: string, n = 4) => (s.length > n * 2 + 1 ? `${s.slice(0, n)}…${s.slice(-n)}` : s)
export const span = (s: number) => (s < 60 ? `${Math.max(1, Math.round(s))} s` : s < 3600 ? `${Math.round(s / 60)} min` : s < 172_800 ? `${(s / 3600).toFixed(1)} h` : `${(s / 86_400).toFixed(1)} days`)
export const date = (t: number | null) => (t ? new Date(t * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Unknown')
