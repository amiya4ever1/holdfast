import { useEffect, useRef, useState } from 'react'
import { brand } from '../brand'
import { contents, get, go, set, setCluster, useApp } from '../state'
import { local } from '../lib/store'
import { Icon } from './icons'
import { Pieces } from './bits'

const COLS = 24, ROWS = 14
export function Hero() {
  const address = brand.hero.address || 'sample-kelp-forest'
  const onChain = !!brand.hero.address
  const reading = useApp(s => s.reading[address])
  const cluster = useApp(s => s.cluster)
  const [src, setSrc] = useState(''), [shown, setShown] = useState(0), [playing, setPlaying] = useState(false), [failed, setFailed] = useState('')
  const video = useRef<HTMLVideoElement>(null), veil = useRef<HTMLCanvasElement>(null)
  const total = reading?.of || 0

  useEffect(() => {
    if (onChain && get().cluster !== brand.hero.cluster) { setCluster(brand.hero.cluster) }
    let url = ''
    contents(address).then(c => { url = URL.createObjectURL(new Blob([c.bytes as BlobPart], { type: c.entry.type })); setSrc(url) }, e => setFailed(e.message))
    return () => { if (url) URL.revokeObjectURL(url) }
  }, [address, onChain])

  // Uncover the picture at the pace the ledger is walked through, then play.
  useEffect(() => {
    if (!src || !total) return
    const c = veil.current!, x = c.getContext('2d')!
    c.width = COLS; c.height = ROWS
    x.fillStyle = '#06191c'; x.fillRect(0, 0, COLS, ROWS)
    const order = Array.from({ length: COLS * ROWS }, (_, i) => i).sort((a, b) => ((a * 7919) % 337) / 337 + Math.floor(b / COLS) * -0.09 - (((b * 7919) % 337) / 337 + Math.floor(a / COLS) * -0.09))
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const len = still ? 1 : 3200, t0 = performance.now(); let raf = 0, done = 0
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / len), upTo = Math.floor(p * order.length)
      for (; done < upTo; done++) x.clearRect(order[done] % COLS, Math.floor(order[done] / COLS), 1, 1)
      setShown(Math.floor(p * total))
      if (p < 1) raf = requestAnimationFrame(step); else if (!still) video.current?.play().catch(() => {})
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [src, total])

  const row = reading?.rows[Math.max(0, Math.min(shown, reading.rows.length) - 1)]
  const complete = shown > 0 && shown === total
  return (
    <section className="hero" aria-label="Opening film">
      <div className="film">
        <div className="frame">
          {src && <video ref={video} src={src} muted loop playsInline onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} aria-label="Kelp swaying in green water" />}
          <canvas ref={veil} className="veil" aria-hidden />
          {complete && <button className="play" onClick={() => { const v = video.current!; v.paused ? v.play() : v.pause() }} aria-label={playing ? 'Pause' : 'Play'}><Icon n={playing ? 'pause' : 'open'} s={18} /></button>}
          {failed && <p className="film-msg">{failed}</p>}
        </div>
        <Pieces total={total || 1} have={shown} cell={5} gap={1} />
      </div>
      <div className="pitch">
        <h1>{onChain ? 'This film has no server.' : 'Put a file where no server can drop it.'}</h1>
        <p>{onChain
          ? `It is held in ${total.toLocaleString()} Solana transactions. Your browser fetched each one, joined the pieces and checked the result.`
          : `This film was cut into ${total ? total.toLocaleString() : 'hundreds of'} pieces, each the size of one Solana transaction, then joined and checked in your browser. Publish yours and the pieces go on chain.`}</p>
        <div className={`ticker ${complete ? 'ok' : ''}`} role="status">
          <span className="mono">{row ? (complete ? reading!.done ? 'SHA-256 matches' : '' : row.sig.slice(0, 22) + '…') : 'Preparing'}</span>
          <span>{total ? `${shown.toLocaleString()} of ${total.toLocaleString()}` : ''}</span>
        </div>
        <div className="actions">
          <button className="btn main" onClick={() => set({ dialog: 'publish' })}><Icon n="publish" /> Publish a file</button>
          <button className="btn ghost" onClick={() => go('why')}>What it solves</button>
          {!onChain && <span className="note">This one is a bundled sample. {cluster === 'devnet' ? 'Publishing uses Devnet, where SOL is free.' : ''}</span>}
        </div>
      </div>
      <button className="iconbtn hero-x" aria-label="Hide the opening film" onClick={() => { local.set('hero', false); set({ showHero: false }) }}><Icon n="close" /></button>
    </section>
  )
}
