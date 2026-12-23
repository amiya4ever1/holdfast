/**
 * The scene behind the home page. Solana's blocks run past like freight wagons at dusk, one step
 * per real slot. The picture is cut, rides away on them, and is joined again as `story` goes 0 → 3.
 */
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const N = 26, STEP = 3.7, W = 2.3, H = 2.3, D = 3.25, NEAR = 7, X = 2.75
const COLS = 24, ROWS = 14, PW = 4.3, PH = PW * 9 / 16
export interface Train { step(slot: number): void; story(v: number): void; frame(seconds: number, dt: number): void; resize(w: number, h: number, ratio: number): void; dispose(): void }

const SKY = /* glsl */`
vec3 dusk(float y, float x){ // y: -1 below the horizon … 1 overhead, x: distance from the sun
  vec3 c = mix(vec3(1.0,.66,.40), vec3(.93,.36,.27), smoothstep(0.,.13,y));
  c = mix(c, vec3(.44,.21,.24), smoothstep(.09,.24,y));
  c = mix(c, vec3(.055,.135,.21), smoothstep(.17,.42,y));
  c = mix(c, vec3(.012,.04,.085), smoothstep(.36,.85,y));
  c = mix(c, vec3(.07,.13,.22), smoothstep(.25,1.5,x)*.55*(1.-smoothstep(.0,.6,y)*.5));
  float s = length(vec2(x, y-.035));
  c += vec3(1.,.62,.32)*exp(-s*7.)*.75;
  return mix(c, vec3(1.,.93,.78), smoothstep(.082,.078,s));
}`

export function createTrain(canvas: HTMLCanvasElement, picture: string, still = false): Train {
  const gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: still })
  gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.08
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(36, 1, .1, 260)
  scene.fog = new T.Fog(0xd9694f, 16, 88)

  const skyMat = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false, toneMapped: false,
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 p; ${SKY}
      float h(vec2 v){ return fract(sin(dot(v,vec2(12.9898,78.233)))*43758.5453); }
      float n(vec2 v){ vec2 i=floor(v),f=fract(v); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
      void main(){ vec3 d = normalize(p); float az = atan(d.x,-d.z)-.16; vec3 c = dusk(max(d.y,0.)*1.6, abs(az));
        float b = n(vec2(az*3.,d.y*46.))*.6+n(vec2(az*7.,d.y*120.))*.4; // long thin clouds
        c = mix(c, c*vec3(.55,.42,.5)+vec3(.13,.03,.03), smoothstep(.56,.8,b)*smoothstep(.02,.1,d.y)*smoothstep(.42,.16,d.y)*.75);
        float st = step(.9985,h(floor(vec2(az*340.,d.y*340.))))*smoothstep(.32,.6,d.y); c += st*.5;
        c = mix(c, vec3(.012,.034,.058), smoothstep(-.002,-.03,d.y)); c += (h(gl_FragCoord.xy)-.5)/200.; gl_FragColor = vec4(c,1.); #include <colorspace_fragment>
      }`.replace('#include <colorspace_fragment>', '\n#include <colorspace_fragment>\n'),
  })
  const sky = new T.Mesh(new T.SphereGeometry(200, 48, 32), skyMat)
  scene.add(sky)

  // Everything shiny reflects the same dusk.
  const pm = new T.PMREMGenerator(gl), es = new T.Scene(), esky = sky.clone(); es.add(esky)
  const ground = new T.Mesh(new T.CircleGeometry(190, 32), new T.MeshBasicMaterial({ color: 0x16222f })); ground.rotation.x = -Math.PI / 2; ground.position.y = -6; es.add(ground)
  const env = pm.fromScene(es, 0, .1, 300); scene.environment = env.texture; scene.environmentIntensity = 1.25
  const sun = new T.DirectionalLight(0xffa56b, 3.4); sun.position.set(6, 5, -30); scene.add(sun)
  const fill = new T.DirectionalLight(0xffc9a0, 3.1); fill.position.set(-16, 7, 5); scene.add(fill)

  // Wagons, and their reflection under a wet floor.
  const box = new RoundedBoxGeometry(W, H, D, 4, .1)
  const paint = new T.MeshPhysicalMaterial({ color: 0xffffff, metalness: .35, roughness: .34, clearcoat: 1, clearcoatRoughness: .16 })
  paint.onBeforeCompile = s => { // ribs, like a container's side
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vN0;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vN0 = normal;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vN0;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float inside = step(abs(vP.y),${(H / 2 - .2).toFixed(2)})*step(abs(vP.z),${(D / 2 - .17).toFixed(2)})*step(.9,abs(vN0.x));
        float w = 6.2832*vP.z/.29; float fw = fwidth(w); float rib = clamp(sin(w)*1.6,-1.,1.)*cos(w)*inside*smoothstep(2.4,.6,fw);
        normal = normalize(normal + (viewMatrix*vec4(0.,0.,rib*.55,0.)).xyz);`)
  }
  const wagons = new T.InstancedMesh(box, paint, N), mirror = new T.InstancedMesh(box, paint.clone(), N)
  ;(mirror.material as T.MeshPhysicalMaterial).onBeforeCompile = paint.onBeforeCompile
  const dim = mirror.material as T.MeshPhysicalMaterial
  dim.side = T.BackSide; dim.envMapIntensity = .35; dim.clearcoat = 0; dim.metalness = 0; dim.roughness = .8
  wagons.frustumCulled = mirror.frustumCulled = false
  const paints = [0x2a6f86, 0x1f4c68, 0xe2502c, 0x173c55, 0xf0b36a, 0x2a6f86, 0xb7382a, 0x1f4c68, 0xdfe3da, 0xe2502c, 0x173c55]
  for (let i = 0; i < N; i++) { const c = new T.Color(paints[(i * 7) % paints.length]); wagons.setColorAt(i, c); mirror.setColorAt(i, c.clone().multiplyScalar(.5)) }
  scene.add(wagons, mirror)
  const floor = new T.Mesh(new T.PlaneGeometry(400, 400), new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 w; void main(){ w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
    fragmentShader: `varying vec3 w; ${SKY}
      void main(){ vec3 v = w-cameraPosition; float dist=length(v.xz); vec3 d=normalize(v); float az=atan(d.x,-d.z)-.16;
        vec3 far = dusk(abs(d.y)*1.6, abs(az)); float rip = sin(w.z*2.1+sin(w.x*.7)*2.)*.5+.5; float az2 = abs(az);
        vec3 c = mix(vec3(.008,.028,.050), far*vec3(.62,.60,.66), pow(smoothstep(7.,110.,dist),1.35));
        c += vec3(1.,.50,.22)*exp(-az2*9.)*(.16+.3*rip*smoothstep(8.,40.,dist)); // the sun's path on the water
        float rail = smoothstep(.05,.02,abs(abs(w.x-${X.toFixed(2)})-.72)); c = mix(c, far*1.15, rail*.6);
        float tie = step(.62,fract(w.z*1.1))*step(abs(w.x-${X.toFixed(2)}),1.05)*smoothstep(26.,8.,dist); c *= 1.-tie*.35;
        gl_FragColor = vec4(c, mix(.74,.95,smoothstep(3.,60.,dist))); \n#include <colorspace_fragment>\n }`,
  }))
  floor.rotation.x = -Math.PI / 2; floor.renderOrder = 1; scene.add(floor)

  // Real slot numbers, painted on the nearest wagons.
  const plates = Array.from({ length: N }, () => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128
    const t = new T.CanvasTexture(c); t.anisotropy = 8; t.colorSpace = T.SRGBColorSpace
    const m = new T.Mesh(new T.PlaneGeometry(2.5, .625), new T.MeshBasicMaterial({ map: t, transparent: true,  polygonOffset: true, polygonOffsetFactor: -2 }))
    m.rotation.y = -Math.PI / 2; m.renderOrder = 2; scene.add(m)
    return { m, t, c, n: -1 }
  })
  const paintPlate = (p: typeof plates[0], n: number) => {
    if (p.n === n) return
    p.n = n
    const x = p.c.getContext('2d')!; x.clearRect(0, 0, 512, 128)
    if (n > 0) { x.fillStyle = 'rgba(255,246,232,.96)'; let px = 150; const font = () => { x.font = `800 ${px}px "Sofia Sans Extra Condensed Variable", "Arial Narrow", sans-serif` }; font(); while (x.measureText(n.toLocaleString('en')).width > 500 && px > 40) { px -= 4; font() } x.textAlign = 'right'; x.textBaseline = 'middle'; x.fillText(n.toLocaleString('en'), 504, 68) }
    p.t.needsUpdate = true
  }

  // The picture and its pieces.
  const cell = new T.BoxGeometry(PW / COLS, PH / ROWS, .06), cells = new T.InstancedBufferGeometry()
  cells.index = cell.index; for (const k of ['position', 'normal', 'uv']) cells.setAttribute(k, cell.getAttribute(k))
  const count = COLS * ROWS, g = new Float32Array(count * 2), s = new Float32Array(count * 4)
  const rnd = (i: number) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v) }
  for (let i = 0; i < count; i++) {
    const cx = i % COLS, cy = Math.floor(i / COLS); g[i * 2] = cx; g[i * 2 + 1] = cy
    const j = Math.floor(i / count * 14), k = i % 24
    s.set([j, ((k % 6) - 2.5) * .4, (Math.floor(k / 6) - 1.5) * .34 - .2, rnd(i)], i * 4)
  }
  cells.setAttribute('aGrid', new T.InstancedBufferAttribute(g, 2)); cells.setAttribute('aRide', new T.InstancedBufferAttribute(s, 4)); cells.instanceCount = count
  const tex = new T.TextureLoader().load(picture); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4
  const u = { uPic: { value: tex }, uCut: { value: 0 }, uFly: { value: 0 }, uJoin: { value: 0 }, uShow: { value: 0 }, uPos: { value: 0 }, uTime: { value: 0 }, uAt: { value: new T.Vector3() }, uSize: { value: 1 } }
  const pieces = new T.Mesh(cells, new T.ShaderMaterial({
    uniforms: u, side: T.DoubleSide,
    vertexShader: `attribute vec2 aGrid; attribute vec4 aRide; uniform float uCut,uFly,uJoin,uShow,uPos,uTime,uSize; uniform vec3 uAt; varying vec2 vUv; varying float vFront,vE; varying vec3 vN;
      void main(){
        float r = aRide.w, col = aGrid.x/${COLS}.;
        float show = smoothstep(r*.5, r*.5+.5, uShow);
        float a = smoothstep(r*.45+col*.15, r*.45+col*.15+.4, uFly), b = smoothstep(r*.45+(1.-col)*.15, r*.45+(1.-col)*.15+.4, uJoin), e = a*(1.-b);
        vec2 q = (aGrid-vec2(${(COLS - 1) / 2},${(ROWS - 1) / 2}))*vec2(${(PW / COLS).toFixed(5)},${(PH / ROWS).toFixed(5)});
        float open = uCut*(1.-b);
        vec3 pic = uAt + vec3(q*(1.+open*.32),0.)*uSize + open*vec3(sin(uTime*.8+r*20.)*.03,cos(uTime*.7+r*31.)*.04,(r-.5)*1.1);
        float z = ${NEAR.toFixed(1)}-mod(aRide.x+uPos,14.)*${STEP.toFixed(2)};
        vec3 car = vec3(${(X - W / 2 - .035).toFixed(3)}, ${(H / 2 + .12).toFixed(2)}+aRide.z, z+aRide.y);
        float arc = sin(3.14159*e); vec3 at = mix(pic,car,e)+vec3(-arc*(.4+r),arc*(.5+r*1.5),arc*(r-.5)*2.);
        float th = -1.5708*e + arc*(r-.5)*5.; float c=cos(th),sn=sin(th);
        float size = mix(uSize, 1.55, e)*show; vec3 p = position*size*(1.-.001);
        p = vec3(c*p.x+sn*p.z, p.y, -sn*p.x+c*p.z); vN = vec3(c*normal.x+sn*normal.z,normal.y,-sn*normal.x+c*normal.z);
        vUv = (aGrid+uv)/vec2(${COLS}.,${ROWS}.); vFront = step(.5,normal.z); vE = e;
        gl_Position = projectionMatrix*viewMatrix*vec4(at+p,1.);
      }`,
    fragmentShader: `uniform sampler2D uPic; varying vec2 vUv; varying float vFront,vE; varying vec3 vN;
      void main(){ vec3 c = texture2D(uPic,vUv).rgb; vec3 side = vec3(1.,.42,.2)*(.55+.45*max(0.,dot(normalize(vN),normalize(vec3(.4,.8,.3)))));
        c = mix(side, c*(1.+vE*.45), vFront); gl_FragColor = vec4(c,1.); \n#include <colorspace_fragment>\n }`,
  }))
  pieces.frustumCulled = false; scene.add(pieces)

  let pos = 0, goal = 0, slot = 0, story = 0, seen = 0, narrow = false, aspect = 1.6
  const m = new T.Matrix4(), look = new T.Vector3(), eye = new T.Vector3()
  const ease = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
  const mix = (a: number, b: number, t: number) => a + (b - a) * t
  return {
    step(n) { if (n > slot) { goal += slot ? Math.min(3, n - slot) : 1; slot = n } },
    story(v) { story = v },
    frame(time, dt) {
      // Without a network the train coasts slowly, and the wagons carry no numbers.
      if (still) pos = time; else { if (!slot) goal += dt * .5; pos += (goal - pos) * (1 - Math.exp(-dt * 3.2)) }
      seen += (story - seen) * (still ? 1 : 1 - Math.exp(-dt * 7))
      for (let j = 0; j < N; j++) {
        const back = (j + pos) % N, z = NEAR - back * STEP
        wagons.setMatrixAt(j, m.makeTranslation(X, H / 2 + .12, z)); mirror.setMatrixAt(j, m.makeScale(1, -1, 1).setPosition(X, -H / 2 - .12, z))
        const p = plates[j]; p.m.visible = back < 13 && !still
        p.m.position.set(X - W / 2 - .012, H - .24, z - .1)
        if (p.m.visible) paintPlate(p, slot ? slot - Math.floor(back) : 0)
      }
      wagons.instanceMatrix.needsUpdate = mirror.instanceMatrix.needsUpdate = true
      u.uPos.value = pos; u.uTime.value = time
      u.uShow.value = ease(.25, .75, seen); u.uCut.value = ease(.95, 1.35, seen); u.uFly.value = Math.min(1, Math.max(0, (seen - 1.45) / .75)); u.uJoin.value = Math.min(1, Math.max(0, (seen - 2.35) / .55))
      pieces.visible = seen > .2 && !still
      const side = ease(.3, 1, seen), ride = ease(1.45, 2.05, seen) * (1 - ease(2.35, 2.9, seen))
      const back = narrow ? 3.2 : 0
      eye.set(mix(mix(0, -.5, side), -4.6, ride), mix(mix(1.15, 1.65, side), 2.5, ride), mix(9.6, 9.2, side) + back - ride * 1.2)
      look.set(mix(mix(narrow ? 1.35 : -.45, narrow ? .35 : .1, side), 1.5, ride), mix(mix(narrow ? .2 : 1.72, narrow ? .6 : 1.6, side), 1.35, ride), mix(-6, -3.2, ride))
      if (!still) eye.x += Math.sin(time * .21) * .06; eye.y += Math.sin(time * .17) * .03
      cam.position.copy(eye); cam.lookAt(look)
      u.uAt.value.set(narrow ? 0 : -1.25, narrow ? 2.1 : 1.72, 1.2); u.uSize.value = narrow ? .82 : Math.min(1, aspect / 1.6)
      gl.render(scene, cam)
    },
    resize(w, h, r) { gl.setPixelRatio(r); gl.setSize(w, h, false); aspect = w / h; narrow = aspect < .95; cam.aspect = aspect; cam.fov = narrow ? 44 : 36; cam.updateProjectionMatrix() },
    dispose() { gl.dispose(); env.dispose(); pm.dispose(); tex.dispose(); box.dispose(); paint.dispose() },
  }
}
