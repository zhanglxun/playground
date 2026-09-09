import * as THREE from 'three'
import { pruneSubTexelShadowCasters } from '../shadowBudget'

/**
 * The one place a visitor figure is built.
 *
 * `VisitorRenderer` uses it for the pooled crowd; the model gallery uses it
 * for the scale-reference figure standing beside every model. That sharing is
 * the point: the gallery used to hand-mirror the geometry from a table of
 * constants, and when visitors gained arms, hair and accessories on
 * 2026-09-01 the gallery's ruler silently stayed a headless-looking
 * head-and-torso from the previous design. Two copies of a model drift; one
 * copy cannot.
 *
 * **The head top stays at exactly 1.34 world units** — that is the scale
 * reference every gallery height judgement divides by (see
 * `tools/visitorScaleReference.ts`), so head and torso dimensions are fixed.
 * Accessories may sit above it; a hat is allowed to be taller than its
 * wearer.
 */

/**
 * Visitor palettes. Deliberately saturated and varied — a crowd of four
 * shirt colours read as clones at gameplay distance, which is what prompted
 * the 2026-09-01 pass over this model.
 */
const VISITOR_SHIRT_COLORS = [
  0x46a7d4, 0xf07886, 0x61b86c, 0xf0ae4c, 0x9b7fd4, 0xef6a4a, 0x3fbfae, 0xe8c95f,
] as const
const VISITOR_SKIN_COLORS = [0xf1b58a, 0xe0a074, 0xc98a5f, 0x8d5a3b] as const
const VISITOR_HAIR_COLORS = [0x3a2a20, 0x1c1a1a, 0x6b4a2c, 0xb5843f, 0x8a8f96] as const
const VISITOR_LEG_COLORS = [0x33475b, 0x4a5a6b, 0x6b5a45, 0x2f4858] as const
const VISITOR_HAT_COLORS = [0xf5f0e2, 0xe4683f, 0x4d8fd0, 0x59b06a] as const

export interface VisitorFigure {
  root: THREE.Group
  geometries: THREE.BufferGeometry[]
  materials: THREE.MeshStandardMaterial[]
}

export interface VisitorFigureOptions {
  /**
   * Which variation to build. Appearance is a pure function of this number,
   * never `Math.random()`: pooled models are recycled between visitors, so a
   * crowd must look mixed while any one figure stays put.
   */
  variant: number
  /**
   * Suppresses hat and sunglasses. The gallery's scale reference sets this
   * so the ruler's silhouette ends unambiguously at the top of the head.
   */
  plain?: boolean
  /** Node name, so callers can find their own figures in a shared scene. */
  name?: string
}

export function buildVisitorFigure({
  variant,
  plain = false,
  name = 'Pooled Visitor',
}: VisitorFigureOptions): VisitorFigure {
  // Different primes per trait, so traits don't march in lockstep down the
  // pool (every hat wearer also having the same shirt, and so on).
  const pick = <T>(table: readonly T[], stride: number): T =>
    table[(variant * stride) % table.length]!

  const wearsHat = !plain && variant % 4 === 1
  const wearsGlasses = !plain && variant % 5 === 2
  const wearsSkirt = variant % 3 === 0

  const skin = new THREE.MeshStandardMaterial({
    color: pick(VISITOR_SKIN_COLORS, 5),
    roughness: 0.8,
  })
  const shirt = new THREE.MeshStandardMaterial({
    color: pick(VISITOR_SHIRT_COLORS, 7),
    roughness: 0.75,
  })
  const legs = new THREE.MeshStandardMaterial({
    color: pick(VISITOR_LEG_COLORS, 11),
    roughness: 0.85,
  })
  const hair = new THREE.MeshStandardMaterial({
    color: pick(VISITOR_HAIR_COLORS, 3),
    roughness: 0.9,
  })
  const materials = [skin, shirt, legs, hair]

  const geometries: THREE.BufferGeometry[] = []
  const track = <T extends THREE.BufferGeometry>(geometry: T): T => {
    geometries.push(geometry)
    return geometry
  }

  const root = new THREE.Group()
  root.name = name

  // Head and torso: fixed geometry, the scale reference depends on them.
  const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.22, 10, 8)), skin)
  head.name = 'Visitor Head'
  head.position.y = 1.12
  // Segment counts raised from (3, 6): the hexagonal torso showed a visible
  // zigzag silhouette at the shoulders. Dimensions are unchanged — those are
  // what `tools/visitorScaleReference.ts` records.
  const body = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.2, 0.34, 4, 10)), shirt)
  body.position.y = 0.72
  root.add(head, body)

  // Hair cap over the crown. The arc is tight on purpose: the head sphere
  // sits mostly inside the torso capsule (visible band is only y 1.09–1.34),
  // so a hemisphere reached below the collar and turned every visitor into a
  // helmet with no face. At 0.35π the cap stops around y 1.23 and leaves a
  // readable face band for the skin tone and sunglasses.
  const hairCap = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.228, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.35)),
    hair,
  )
  hairCap.position.y = 1.12
  root.add(hairCap)

  // Arms — the piece that was missing before this pass. Angled slightly out
  // from the torso so they read as arms rather than as a thicker body.
  const armGeometry = track(new THREE.CapsuleGeometry(0.062, 0.3, 3, 5))
  const handGeometry = track(new THREE.SphereGeometry(0.062, 6, 5))
  for (const side of [-1, 1] as const) {
    const armPose = new THREE.Group()
    armPose.name = side < 0 ? 'Visitor Left Arm' : 'Visitor Right Arm'
    armPose.position.set(side * 0.235, 0.86, 0)
    const arm = new THREE.Mesh(armGeometry, shirt)
    arm.position.set(0, -0.12, 0)
    arm.rotation.z = side * 0.22
    const hand = new THREE.Mesh(handGeometry, skin)
    hand.position.set(side * 0.05, -0.31, 0)
    armPose.add(arm, hand)
    root.add(armPose)
  }

  if (wearsSkirt) {
    const skirt = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.29, 0.3, 8)), shirt)
    skirt.position.y = 0.47
    root.add(skirt)
    const legGeometry = track(new THREE.BoxGeometry(0.1, 0.3, 0.11))
    for (const side of [-1, 1] as const) {
      const leg = new THREE.Mesh(legGeometry, legs)
      leg.position.set(side * 0.09, 0.18, 0)
      root.add(leg)
    }
  } else {
    const legGeometry = track(new THREE.BoxGeometry(0.12, 0.42, 0.13))
    for (const side of [-1, 1] as const) {
      const leg = new THREE.Mesh(legGeometry, legs)
      leg.position.set(side * 0.1, 0.24, 0)
      root.add(leg)
    }
  }

  if (wearsHat) {
    const hat = new THREE.MeshStandardMaterial({
      color: pick(VISITOR_HAT_COLORS, 13),
      roughness: 0.8,
    })
    materials.push(hat)
    const brim = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 10)), hat)
    brim.position.y = 1.26
    const crown = new THREE.Mesh(track(new THREE.CylinderGeometry(0.19, 0.21, 0.16, 10)), hat)
    crown.position.y = 1.35
    root.add(brim, crown)
  }

  if (wearsGlasses) {
    const shades = new THREE.MeshStandardMaterial({
      color: 0x22303c,
      roughness: 0.3,
      metalness: 0.2,
    })
    materials.push(shades)
    const lens = new THREE.Mesh(track(new THREE.BoxGeometry(0.33, 0.08, 0.04)), shades)
    lens.position.set(0, 1.16, 0.2)
    root.add(lens)
  }

  root.traverse((object) => {
    if (object instanceof THREE.Mesh) object.castShadow = true
  })
  // 胳膊、手、腿、镜片的横截面都不到 0.14 世界单位 = 不足一个阴影纹素，投不出任何
  // 可分辨的东西，却每人各要一次阴影通道提交（一张图二十来个游客 ≈ 两百次）。头、
  // 躯干、帽子、裙摆都够大，留着——落在地上的还是一团认得出是人的影子。
  pruneSubTexelShadowCasters(root)

  return { root, geometries, materials }
}
