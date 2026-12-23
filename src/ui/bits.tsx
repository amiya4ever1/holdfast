import { useEffect, useRef, type ReactNode } from 'react'
import { clusters } from '../brand'
import { closeDialog, copy, get } from '../state'
import { Icon } from './icons'

/** The pieces of a file as a field of cells. Used wherever a file is read or written. */
export function Pieces({ total, have, tone = 'read', cell = 7, gap = 2, fit = false }: { total: number; have: number | ((i: number) => boolean); tone?: 'read' | 'write'; cell?: number; gap?: number; fit?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!
    const draw = () => {
      const w = c.clientWidth, h = c.clientHeight, r = devicePixelRatio || 1
      if (!w || !h) return
      c.width = w * r; c.height = h * r
      const x = c.getContext('2d')!; x.scale(r, r)
      const st = getComputedStyle(c), on = st.getPropertyValue(tone === 'write' ? '--coral' : '--kelp'), off = st.getPropertyValue('--cell')
      // With room to spare, grow the cells until the field is full.
      if (fit) while (cell < 40 && Math.floor((w + gap) / (cell + 1 + gap)) * Math.floor((h + gap) / (cell + 1 + gap)) >= total) cell++
      const step = cell + gap, cols = Math.max(1, Math.floor((w + gap) / step)), rows = Math.max(1, Math.floor((h + gap) / step)), n = Math.min(cols * rows, Math.max(total, 1))
      const has = typeof have === 'function' ? have : (i: number) => i < have
      const cw = !fit && total < cols ? (w + gap) / Math.max(1, total) : step
      for (let i = 0; i < n; i++) {
        // With more pieces than cells, one cell stands for a run of pieces.
        const a = Math.floor(i * total / n), b = Math.max(a + 1, Math.floor((i + 1) * total / n))
        let k = 0; for (let j = a; j < b; j++) if (has(j)) k++
        x.globalAlpha = 1; x.fillStyle = off; x.fillRect((i % cols) * cw, Math.floor(i / cols) * step, cw - gap, cell)
        if (k) { x.globalAlpha = 0.35 + 0.65 * k / (b - a); x.fillStyle = on; x.fillRect((i % cols) * cw, Math.floor(i / cols) * step, cw - gap, cell) }
      }
    }
    draw()
    const o = new ResizeObserver(draw); o.observe(c)
    return () => o.disconnect()
  })
  return <canvas ref={ref} className="pieces" aria-hidden />
}

export function Dialog({ title, children, wide, className = '' }: { title: ReactNode; children: ReactNode; wide?: boolean; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  return (
    <dialog ref={ref} className={`dialog ${wide ? 'wide' : ''} ${className}`} onCancel={e => { e.preventDefault(); closeDialog() }} onMouseDown={e => { if (e.target === ref.current) closeDialog() }}>
      <div className="dialog-in">
        <header><h2>{title}</h2><button className="iconbtn" onClick={closeDialog} aria-label="Close"><Icon n="close" /></button></header>
        {children}
      </div>
    </dialog>
  )
}
export const explorer = (kind: 'tx' | 'address', id: string) => `https://explorer.solana.com/${kind}/${id}${clusters[get().cluster].explorer}`
export const Out = ({ href, children, label }: { href: string; children?: ReactNode; label?: string }) =>
  <a className="out" href={href} target="_blank" rel="noopener noreferrer" aria-label={label}>{children}<Icon n="out" s={13} /></a>
export const Copy = ({ text, what }: { text: string; what: string }) =>
  <button className="iconbtn tiny" title={`Copy ${what.toLowerCase()}`} aria-label={`Copy ${what.toLowerCase()}`} onClick={() => copy(text, what)}><Icon n="copy" s={13} /></button>
