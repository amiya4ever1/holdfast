import { Contract } from './bits'
import { useEffect, useRef, useState } from 'react'
import { brand, clusters } from '../brand'
import { get, set, useApp } from '../state'
import { size } from '../lib/kinds'
import { PIECE } from '../lib/protocol'
import type { Train } from '../scene/train'
import picture from '../samples/still-water.webp?url'
import wide from '../scene/poster.webp?url'
import tall from '../scene/poster-tall.webp?url'

/** The opening: a file is cut, carried off by the live chain and joined again, as far as you scroll. */
export function Story() {
  const box = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null), stage = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const net = useApp(s => s.net), cluster = useApp(s => s.cluster), sample = useApp(s => s.samples.find(e => e.address === 'sample-still-water'))
  const train = useRef<Train | null>(null), draw = useRef<() => void>(() => {})

  useEffect(() => {
    let dead = false, raf = 0, seen = true, last = 0, slow = 0, frames = 0, ratio = Math.min(devicePixelRatio || 1, 1.75)
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    const c = canvas.current!, el = box.current!
    const place = () => {
      const v = Math.min(1, Math.max(0, -el.getBoundingClientRect().top / Math.max(1, el.offsetHeight - innerHeight))) * 3.15
      train.current?.story(Math.min(3, v))
      stage.current!.dataset.at = v < .42 ? '0' : v < 1.5 ? '1' : v < 2.42 ? '2' : '3'
    }
    const size = () => { train.current?.resize(c.clientWidth, c.clientHeight, ratio); draw.current() }
    const loop = (t: number) => {
      raf = 0
      if (dead || !seen) return
      const dt = Math.min(.1, (t - last) / 1000); last = t
      train.current!.frame(t / 1000, dt)
      // Slower machines get fewer pixels, not fewer frames.
      if (++frames > 20 && dt > .026) slow++
      if (frames === 80) { if (slow > 30 && ratio > .6) { ratio *= .7; size() } frames = slow = 0 }
      raf = requestAnimationFrame(loop)
    }
    const wake = () => { if (!raf && !calm && train.current) { last = performance.now(); raf = requestAnimationFrame(loop) } }
    draw.current = () => { if (calm) train.current?.frame(0, 10) }
    const scroll = () => { place(); draw.current() }
    place()
    addEventListener('scroll', scroll, { passive: true })
    const ro = new ResizeObserver(size); ro.observe(c)
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake() }); io.observe(el)
    Promise.all([import('../scene/train'), document.fonts.load('800 100px "Sofia Sans Extra Condensed Variable"').catch(() => [])]).then(([m]) => {
      if (dead) return
      train.current = m.createTrain(c, picture)
      if (get().net.slot) train.current.step(get().net.slot)
      size(); place(); draw.current(); wake(); setReady(true)
    }).catch(() => { /* no WebGL: the still picture stays */ })
    return () => { dead = true; cancelAnimationFrame(raf); removeEventListener('scroll', scroll); ro.disconnect(); io.disconnect(); train.current?.dispose(); train.current = null }
  }, [])
  useEffect(() => { train.current?.step(net.slot); draw.current() }, [net.slot])

  return (
    <section className="story" ref={box} aria-label="How it works">
      <div className="stage" ref={stage} data-at="0">
        <picture className="poster"><source media="(max-aspect-ratio: 19/20)" srcSet={tall} /><img src={wide} alt="" /></picture>
        <canvas ref={canvas} className={ready ? 'ready' : ''} aria-hidden />
        <div className="shade" aria-hidden />
        <div className="say s0">
          <h1>Load your file onto Solana</h1>
          <div>
            <p>{brand.name} cuts it into pieces and sends each one off in a transaction. Anyone can put it back together from the chain, with or without this site.</p>
            <div className="row"><button className="btn main large" onClick={() => set({ dialog: 'publish' })}>Publish a file</button><a className="btn large" href="#/library">Open the library</a></div>
            <Contract />
          </div>
        </div>
        <div className="say s1"><h2>Cut</h2><p>Your browser slices the file into pieces of {PIECE} bytes, as much as one Solana transaction can carry in a memo.{sample && ` This picture is ${size(sample.body)}, so it takes ${sample.pieces}.`}</p></div>
        <div className="say s2"><h2>Carried</h2><p>You sign once. The pieces then board the blocks as they come past. The numbers on the wagons are {clusters[cluster].label} slots, painted on as they reach you.</p></div>
        <div className="say s3"><h2>Joined</h2><p>Your browser collects the pieces and joins them. The SHA-256 written down before the cut has to match, or the file stays shut.</p></div>
        <p className="plate" role="status">{net.slot ? <><i className={net.online} />{clusters[cluster].label} slot <b>{net.slot.toLocaleString('en')}</b>{net.tps > 0 && <span className="hide-s">{Math.round(net.tps).toLocaleString('en')} transactions a second</span>}</> : net.online === 'offline' ? 'Solana cannot be reached from here' : `Connecting to ${clusters[cluster].label}`}</p>
      </div>
    </section>
  )
}
