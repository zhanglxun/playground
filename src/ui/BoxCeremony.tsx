import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { disposePreviewRenderer } from '../rendering/webglLifecycle'
import { useGameStore, type BoxNote } from '../store/gameStore'
import { BLIND_BOX_TUNING } from '../themes/coralArchipelago/blindBox/blindBoxRules'
import { containerKits } from '../themes/coralArchipelago/blindBox/freighterGeometry'
import { CONTAINER_COLORS } from '../themes/coralArchipelago/blindBox/freighterShape'
import { toyMaterialParameters } from '../themes/coralArchipelago/blindBox/meshKit'
import { BOX_EGGS, toyById } from '../themes/coralArchipelago/blindBox/toyCatalog'
import { eggKit, toyKit } from '../themes/coralArchipelago/blindBox/toyModels'
import {
  CEREMONY_STAGES,
  type BoxReveal,
  type BoxStage,
  type FishingSnapshot,
} from '../themes/shared/boatFishing'
import { GAMEPAD_KEYS, KEYBOARD_KEYS, type KeyLabels } from './keyLabels'

/**
 * 开盲盒的中央仪式（规划 1.15.0 第二轮）：屏幕中央一层半透明遮罩，箱子悬在中间——
 * 先越转越快、越抖越凶（声音「咚—咚—咚咚咚咚」在 `AudioControls`），到最高潮突然停住、箱盖
 * 炸飞，一道按稀有度上色的光柱冲上去、细圆点彩带四散（约 4px、靠数量撑密度、不拖尾），玩具从
 * 箱子里升起来转圈，名字、星级、系列徽章的卡片浮出来，按「收下」回到航行。
 *
 * 节奏由钓鱼会话推（`spin → burst → reveal → card`），这里只按阶段和秒数画；按一下快进到卡片。
 * 世界照常渲染（乐园不暂停，D14），小艇这时不驾驶。3D 是一个独立的小 three 场景，不进世界预算。
 */
type CeremonySnapshot = Extract<FishingSnapshot, { phase: 'box' }> & { reveal: BoxReveal }

const STAGE_TITLES: Partial<Record<BoxStage, string>> = {
  spin: '转呀转……',
  burst: '砰！',
  reveal: '哇——',
}

const TIER_TITLES: Record<BoxReveal['tier'], string> = {
  hidden: '隐藏款！金光闪闪！',
  rare: '稀有玩具！',
  common: '开到玩具了！',
  empty: '空箱子……可是有惊喜！',
}
const TIER_STARS: Record<BoxReveal['tier'], number> = { empty: 0, common: 1, rare: 2, hidden: 3 }
const TIER_TAGS: Record<BoxReveal['tier'], string> = {
  hidden: '隐藏款',
  rare: '稀有',
  common: '普通',
  empty: '空箱彩蛋',
}

/** 光柱和细圆点的颜色 = 稀有度：空箱灰白、普通白、稀有蓝紫、隐藏款金。 */
const CEREMONY_COLORS: Record<BoxReveal['tier'], { beam: string; sparks: readonly string[] }> = {
  empty: { beam: '#c9d6de', sparks: ['#bfe9ff', '#ffffff'] },
  common: { beam: '#ffffff', sparks: ['#ffffff', '#ffe58a'] },
  rare: { beam: '#8f6bff', sparks: ['#a98bff', '#7fd6ff', '#ffffff'] },
  hidden: { beam: '#ffcf3a', sparks: ['#ffd84a', '#fff2b0', '#ff9a3a', '#ffffff'] },
}

const isCeremony = (fishing: FishingSnapshot | null): fishing is CeremonySnapshot =>
  fishing?.phase === 'box' && CEREMONY_STAGES.includes(fishing.stage) && fishing.reveal !== null

export function BoxCeremony({ onPress }: { onPress: () => void }) {
  const fishing = useGameStore((state) => state.fishing)
  const note = useGameStore((state) => state.boxNote)
  const gamepad = useGameStore((state) => state.lastInputDevice === 'gamepad')
  if (!isCeremony(fishing)) return null
  return (
    <BoxCeremonyView
      fishing={fishing}
      note={note}
      keys={gamepad ? GAMEPAD_KEYS : KEYBOARD_KEYS}
      onPress={onPress}
    />
  )
}

/** 仪式的画面（导出给单测直接渲染）。 */
export function BoxCeremonyView({
  fishing,
  note,
  keys = KEYBOARD_KEYS,
  onPress,
}: {
  fishing: CeremonySnapshot
  note: BoxNote | null
  keys?: KeyLabels
  onPress: () => void
}) {
  const { reveal, stage } = fishing
  const mine = note?.id === reveal.id ? note : null
  const confirmKey = keys === GAMEPAD_KEYS ? keys.action : '空格'
  return (
    <div
      className={`box-ceremony is-${reveal.tier} stage-${stage}`}
      role="dialog"
      aria-modal="false"
      aria-label="开盲盒"
    >
      <div className="box-ceremony-backdrop" aria-hidden="true" />
      <CeremonyStage reveal={reveal} />
      {stage !== 'card' ? (
        <div className="box-ceremony-caption">
          <strong>{STAGE_TITLES[stage]}</strong>
          <button type="button" className="box-ceremony-skip" onClick={onPress}>
            快进 <kbd>{confirmKey}</kbd>
          </button>
        </div>
      ) : (
        <div className={`box-ceremony-card is-${reveal.tier}`}>
          <small className="box-ceremony-title">{TIER_TITLES[reveal.tier]}</small>
          <span className="box-ceremony-icon" style={{ background: reveal.color }} aria-hidden="true">
            {reveal.emoji}
          </span>
          <strong className="box-ceremony-name">{reveal.name}</strong>
          <span className="box-ceremony-badges">
            <span className="box-ceremony-series">{reveal.seriesLabel}</span>
            <span className={`box-ceremony-tier is-${reveal.tier}`}>{TIER_TAGS[reveal.tier]}</span>
          </span>
          {TIER_STARS[reveal.tier] > 0 && (
            <span className="box-ceremony-stars" aria-label={`${TIER_STARS[reveal.tier]} 颗星`}>
              {'★'.repeat(TIER_STARS[reveal.tier])}
              <i>{'★'.repeat(3 - TIER_STARS[reveal.tier])}</i>
            </span>
          )}
          {reveal.line && <p className="box-ceremony-line">{reveal.line}</p>}
          {mine && (
            <em className={mine.isNew ? 'box-ceremony-note is-new' : 'box-ceremony-note'}>
              {mine.isNew
                ? reveal.tier === 'empty'
                  ? '新彩蛋 · 已放进图鉴「盲盒」'
                  : `新玩具！已放进图鉴「盲盒」（${mine.toys[0]}/${mine.toys[1]}）`
                : `又开到一个 · ×${mine.count}`}
            </em>
          )}
          <button type="button" className="box-ceremony-take" onClick={onPress}>
            收下 <kbd>{confirmKey}</kbd>
          </button>
        </div>
      )}
    </div>
  )
}

/** 一点确定的伪随机（细圆点的方向）。 */
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

const SPARKS = 220

/**
 * 中央的小 three 场景：箱子转、抖、炸盖，光柱、细圆点，玩具升起转圈。阶段和秒数每帧从 store
 * 里读（会话推的），所以和声音、按键快进对得上。没有 WebGL 时画一个会转的箱子图标。
 */
function CeremonyStage({ reveal }: { reveal: BoxReveal }) {
  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const element = host.current
    if (!element) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      queueMicrotask(() => setFailed(true))
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.setClearColor(0x000000, 0)
    element.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.add(new THREE.HemisphereLight(0xe5f8ff, 0x50606a, 2.6))
    const key = new THREE.DirectionalLight(0xfff1dc, 2.6)
    key.position.set(-3, 5, 6)
    scene.add(key)
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100)
    // 取景留足高度：玩具升到最高、光柱冲上去都在画面里（原来玩具顶上被裁掉一截）。
    camera.position.set(0, 2.0, 13)
    camera.lookAt(0, 1.5, 0)
    const disposables: { dispose(): void }[] = []
    const material = new THREE.MeshStandardMaterial(toyMaterialParameters)
    disposables.push(material)
    const build = (kit: { build(): THREE.BufferGeometry }) => {
      const geometry = kit.build()
      disposables.push(geometry)
      return new THREE.Mesh(geometry, material)
    }
    const color = CONTAINER_COLORS[Math.abs([...reveal.id].reduce((sum, c) => sum + c.charCodeAt(0), 0)) % CONTAINER_COLORS.length]!
    const kits = containerKits(color)
    const pivot = new THREE.Group()
    const body = build(kits.body)
    const roof = build(kits.roof)
    pivot.add(body, roof)
    pivot.scale.setScalar(1.3)
    scene.add(pivot)
    const toy = toyById(reveal.id)
    const egg = BOX_EGGS.find((one) => one.id === reveal.id)
    const model = build(toy ? toyKit(toy) : egg ? eggKit(egg) : kits.roof)
    const toyPivot = new THREE.Group()
    toyPivot.add(model)
    model.geometry.computeBoundingBox()
    const size = model.geometry.boundingBox!.getSize(new THREE.Vector3())
    model.position.y = -model.geometry.boundingBox!.min.y
    toyPivot.scale.setScalar(1.9 / Math.max(0.4, size.length()))
    toyPivot.visible = false
    scene.add(toyPivot)
    // 光柱：一根开口的竖筒，叠加发光、颜色 = 稀有度；炸开以后升起来再慢慢淡掉。
    const colors = CEREMONY_COLORS[reveal.tier]
    const beamMaterial = new THREE.MeshBasicMaterial({
      color: colors.beam,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const beamGeometry = new THREE.CylinderGeometry(1.0, 1.35, 12, 24, 1, true)
    // 里面再套一根更亮更细的芯，光柱才有「实心」的亮度。
    const coreMaterial = new THREE.MeshBasicMaterial({
      color: colors.beam === '#ffffff' ? '#fff6d8' : colors.beam,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const coreGeometry = new THREE.CylinderGeometry(0.4, 0.55, 12, 16, 1, true)
    disposables.push(beamMaterial, beamGeometry, coreMaterial, coreGeometry)
    const beam = new THREE.Mesh(beamGeometry, beamMaterial)
    beam.position.y = 6
    const core = new THREE.Mesh(coreGeometry, coreMaterial)
    core.position.y = 6
    scene.add(beam, core)
    // 细圆点：屏幕上约 4px 的圆点（不随远近变大、不拖尾），靠数量撑密度。
    const sparkPositions = new Float32Array(SPARKS * 3)
    const sparkColors = new Float32Array(SPARKS * 3)
    const tint = new THREE.Color()
    for (let i = 0; i < SPARKS; i++) {
      tint.set(colors.sparks[i % colors.sparks.length]!)
      sparkColors.set([tint.r, tint.g, tint.b], i * 3)
    }
    const sparkGeometry = new THREE.BufferGeometry()
    sparkGeometry.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3))
    sparkGeometry.setAttribute('color', new THREE.BufferAttribute(sparkColors, 3))
    const sparkMaterial = new THREE.PointsMaterial({
      size: 4,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      map: dotTexture(),
      alphaTest: 0.2,
    })
    disposables.push(sparkGeometry, sparkMaterial, sparkMaterial.map!)
    const sparks = new THREE.Points(sparkGeometry, sparkMaterial)
    scene.add(sparks)

    const stages = BLIND_BOX_TUNING.stages
    const resize = () => {
      const width = element.clientWidth || 360,
        height = element.clientHeight || 360
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }
    resize()
    window.addEventListener('resize', resize)
    let frame = 0,
      angle = 0,
      last = performance.now(),
      disposed = false
    const draw = () => {
      if (disposed) return
      const now = performance.now()
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const snapshot = useGameStore.getState().fishing
      const stage = snapshot?.phase === 'box' ? snapshot.stage : 'card'
      const elapsed = snapshot?.phase === 'box' ? snapshot.elapsed : 99
      // 从炸开那一刻算起过了多久（卡片阶段也接着算，光柱和细圆点慢慢落完）。
      const since =
        stage === 'spin'
          ? -1
          : stage === 'burst'
            ? elapsed
            : stage === 'reveal'
              ? stages.burst + elapsed
              : stages.burst + stages.reveal + elapsed
      if (stage === 'spin') {
        // 越转越快、越抖越凶。
        const k = Math.min(1, elapsed / stages.spin)
        angle += dt * (1.2 + 16 * k * k)
        const shake = 0.02 + 0.09 * k * k
        pivot.position.set(Math.sin(now * 0.05) * shake, 0.2 + Math.sin(now * 0.037) * shake, 0)
        pivot.rotation.set(Math.sin(now * 0.031) * shake * 2, angle, Math.sin(now * 0.043) * shake * 2)
        roof.position.set(0, 0, 0)
        roof.rotation.set(0, 0, 0)
      } else {
        // 突然停住，箱盖炸上天、翻着飞走。
        pivot.position.set(0, 0.2, 0)
        pivot.rotation.set(0, angle, 0)
        const fly = Math.max(0, since)
        roof.position.set(fly * 1.6, fly * 5 - fly * fly * 2.4, fly * 0.8)
        roof.rotation.set(fly * 5, 0, fly * 3)
      }
      // 光柱：炸开那一刻最亮，之后收到一半亮度一直留到卡片（原来 2.5 秒后就淡得看不见了）。
      const glow = since < 0 ? 0 : Math.min(1, since / 0.12) * Math.max(0.5, 1 - Math.max(0, since - 1.2) / 2)
      const pulse = 1 + 0.06 * Math.sin(now * 0.012)
      beamMaterial.opacity = 0.8 * glow
      coreMaterial.opacity = 0.95 * glow
      const beamRise = Math.min(1, Math.max(0.05, since / 0.3))
      beam.scale.set((0.8 + glow * 0.4) * pulse, beamRise, (0.8 + glow * 0.4) * pulse)
      core.scale.set(pulse, beamRise, pulse)
      beam.position.y = core.position.y = 0.5 + 5.5 * beamRise
      // 开完的箱子沉下去、缩没（炸开以后 0.25 秒起，0.7 秒内），不再一直杵在中间。
      const sunk = since < 0.25 ? 0 : Math.min(1, (since - 0.25) / 0.7)
      pivot.position.y -= sunk * 3.2
      pivot.scale.setScalar(1.3 * (1 - sunk))
      pivot.visible = sunk < 1
      for (let i = 0; i < SPARKS; i++) {
        const life = since < 0 ? -1 : ((since * 0.55 + hash(i)) % 1.4) / 1.4
        if (life < 0 || since < hash(i + 40) * 0.3) {
          sparkPositions.set([0, -100, 0], i * 3)
          continue
        }
        const a = hash(i + 50) * Math.PI * 2
        const speed = 1 + hash(i + 90) * 3.2
        sparkPositions.set(
          [
            Math.cos(a) * speed * life * 1.8,
            1.2 + life * (4 + hash(i + 7) * 3) - life * life * 4.5,
            Math.sin(a) * speed * life * 1.2,
          ],
          i * 3,
        )
      }
      sparkGeometry.getAttribute('position').needsUpdate = true
      // 玩具：从箱子里升起来、慢慢转；空箱彩蛋左右晃（小螃蟹挥钳子那样）。
      const rise = stage === 'reveal' ? Math.min(1, elapsed / stages.reveal) : stage === 'card' ? 1 : 0
      toyPivot.visible = rise > 0
      const ease = 1 - (1 - rise) ** 3
      toyPivot.position.set(0, 0.6 + ease * 1.5 + Math.sin(now * 0.002) * 0.08, 0.2)
      toyPivot.rotation.set(0, now * 0.0012, reveal.tier === 'empty' ? Math.sin(now * 0.008) * 0.25 : 0)
      renderer.render(scene, camera)
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      disposables.forEach((item) => item.dispose())
      disposePreviewRenderer(renderer)
      renderer.domElement.remove()
    }
  }, [reveal])
  return (
    <div className="box-ceremony-stage" ref={host}>
      {failed && (
        <b className="box-ceremony-fallback" aria-hidden="true">
          📦
        </b>
      )}
    </div>
  )
}

/** 细圆点的贴图：一个实心圆（边缘一圈抗锯齿），不是光晕。 */
function dotTexture(): THREE.Texture {
  const size = 32
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2)
      const alpha = d < 0.8 ? 255 : d < 1 ? Math.round(255 * (1 - (d - 0.8) / 0.2)) : 0
      data.set([255, 255, 255, alpha], (y * size + x) * 4)
    }
  const texture = new THREE.DataTexture(data, size, size)
  texture.needsUpdate = true
  return texture
}
