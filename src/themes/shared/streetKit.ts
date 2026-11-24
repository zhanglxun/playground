import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** 共用设施周边街景件类型（排队栏杆、矮围栏、路边串灯）。 */
export type StreetKitKind = 'queue-rail' | 'low-fence' | 'string-lights'

export interface QueueRailPalette {
  /** 立柱与底座色 */
  readonly post: number
  /** 围绳色 */
  readonly rope: number
  readonly roughness?: number
}

export interface LowFencePalette {
  /** 立柱、底座与上横栏色 */
  readonly post: number
  /** 奇数彩旗强调色 */
  readonly accent: number
  /** 下横栏、竖栅条与偶数彩旗色 */
  readonly secondary: number
  readonly roughness?: number
}

export interface StringLightsPalette {
  /** 立柱、底座与灯线色 */
  readonly post: number
  /** 灯泡本色 */
  readonly bulb: number
  /** 灯泡夜间自发光色 */
  readonly bulbEmissive?: number
  readonly roughness?: number
}

export interface StreetKitPalette {
  readonly post: number
  readonly accent: number
  readonly secondary: number
  readonly bulb: number
  readonly bulbEmissive?: number
  readonly roughness?: number
}

export interface StreetKitInstance {
  readonly group: THREE.Group
  update(elapsedGameSeconds: number, daylight: number): void
  dispose(): void
}

/** 嘉年华主题默认配色，保持与原 carnivalStreetscapeModels 完全一致。 */
export const CARNIVAL_STREET_KIT_PALETTE: Readonly<Required<StreetKitPalette>> = {
  post: 0xffcc5c,
  accent: 0xef7c78,
  secondary: 0x52b9cf,
  bulb: 0xfff0cf,
  bulbEmissive: 0xffd77e,
  roughness: 0.65,
}

const DEFAULT_ROUGHNESS = 0.65
const DEFAULT_BULB_EMISSIVE = 0xffd77e

interface SharedGeometryEntry {
  readonly geometries: readonly THREE.BufferGeometry[]
  refs: number
}

interface SharedMaterialEntry {
  readonly material: THREE.MeshStandardMaterial
  refs: number
}

const geometryPool = new Map<StreetKitKind, SharedGeometryEntry>()
const materialPool = new Map<string, SharedMaterialEntry>()

function addToBucket(
  buckets: THREE.BufferGeometry[][],
  bucketIndex: number,
  geometry: THREE.BufferGeometry,
  x: number,
  y: number,
  z: number,
): void {
  geometry.translate(x, y, z)
  buckets[bucketIndex]!.push(geometry)
}

function addPosts(buckets: THREE.BufferGeometry[][], height: number): void {
  for (const x of [-1.6, 1.6]) {
    addToBucket(buckets, 0, new THREE.CylinderGeometry(0.06, 0.08, height, 6), x, height / 2, -0.65)
    addToBucket(buckets, 0, new THREE.CylinderGeometry(0.18, 0.21, 0.08, 8), x, 0.04, -0.65)
  }
}

function buildMergedBuckets(kind: StreetKitKind): THREE.BufferGeometry[] {
  const bucketCount = kind === 'low-fence' ? 3 : 2
  const buckets: THREE.BufferGeometry[][] = Array.from({ length: bucketCount }, () => [])

  if (kind === 'queue-rail' || kind === 'string-lights') {
    const isLights = kind === 'string-lights'
    const height = isLights ? 2.8 : 0.85
    addPosts(buckets, height)
    const points = Array.from(
      { length: 13 },
      (_, i) =>
        new THREE.Vector3(
          -1.6 + (i * 3.2) / 12,
          height - 0.07 - Math.sin((i * Math.PI) / 12) * (isLights ? 0.45 : 0.16),
          -0.65,
        ),
    )
    addToBucket(
      buckets,
      isLights ? 0 : 1,
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(points),
        16,
        isLights ? 0.02 : 0.055,
        4,
        false,
      ),
      0,
      0,
      0,
    )
    if (isLights) {
      for (let i = 0; i < 12; i++) {
        const x = -1.48 + (i * 2.96) / 11
        const y = height - 0.18 - Math.sin(((x + 1.6) / 3.2) * Math.PI) * 0.45
        addToBucket(buckets, 1, new THREE.IcosahedronGeometry(0.09, 0), x, y, -0.65)
      }
    }
  } else {
    const height = 0.7
    addPosts(buckets, height)
    addToBucket(buckets, 0, new THREE.BoxGeometry(3.25, 0.09, 0.08), 0, 0.48, -0.65)
    addToBucket(buckets, 2, new THREE.BoxGeometry(3.25, 0.07, 0.08), 0, 0.2, -0.65)
    for (let i = 0; i < 8; i++) {
      addToBucket(buckets, 2, new THREE.BoxGeometry(0.07, 0.48, 0.07), -1.4 + i * 0.4, 0.32, -0.65)
      const shape = new THREE.Shape()
      shape.moveTo(-0.12, 0)
      shape.lineTo(0.12, 0)
      shape.lineTo(0, -0.25)
      shape.closePath()
      addToBucket(
        buckets,
        i % 2 ? 1 : 2,
        new THREE.ShapeGeometry(shape),
        -1.4 + i * 0.4,
        0.57,
        -0.59,
      )
    }
  }

  return buckets.map((items, index) => {
    const expanded = items.map((geometry) =>
      geometry.index ? geometry.toNonIndexed() : geometry.clone(),
    )
    const merged = mergeGeometries(expanded, false)
    items.forEach((item) => item.dispose())
    expanded.forEach((item) => item.dispose())
    if (!merged) {
      throw new Error(`街景套件几何合并失败：${kind}#${index}`)
    }
    return merged
  })
}

function acquireGeometries(kind: StreetKitKind): readonly THREE.BufferGeometry[] {
  let entry = geometryPool.get(kind)
  if (!entry) {
    entry = { geometries: buildMergedBuckets(kind), refs: 0 }
    geometryPool.set(kind, entry)
  }
  entry.refs += 1
  return entry.geometries
}

function releaseGeometries(kind: StreetKitKind): void {
  const entry = geometryPool.get(kind)
  if (!entry) return
  entry.refs -= 1
  if (entry.refs <= 0) {
    entry.geometries.forEach((geometry) => geometry.dispose())
    geometryPool.delete(kind)
  }
}

interface MaterialSpec {
  readonly color: number
  readonly roughness: number
  readonly emissive?: number
}

function materialKey(spec: MaterialSpec): string {
  const emissive = spec.emissive !== undefined ? spec.emissive.toString(16) : 'none'
  return `${spec.color.toString(16)}:${spec.roughness}:${emissive}`
}

function acquireMaterial(spec: MaterialSpec): {
  readonly key: string
  readonly material: THREE.MeshStandardMaterial
} {
  const key = materialKey(spec)
  let entry = materialPool.get(key)
  if (!entry) {
    const material = new THREE.MeshStandardMaterial({
      color: spec.color,
      roughness: spec.roughness,
    })
    if (spec.emissive !== undefined) {
      material.emissive.setHex(spec.emissive)
    }
    entry = { material, refs: 0 }
    materialPool.set(key, entry)
  }
  entry.refs += 1
  return { key, material: entry.material }
}

function releaseMaterial(key: string): void {
  const entry = materialPool.get(key)
  if (!entry) return
  entry.refs -= 1
  if (entry.refs <= 0) {
    entry.material.dispose()
    materialPool.delete(key)
  }
}

function assemblePiece(
  kind: StreetKitKind,
  materialSpecs: readonly MaterialSpec[],
  name: string,
  emissiveIndex?: number,
): StreetKitInstance {
  const group = new THREE.Group()
  group.name = name

  const geometries = acquireGeometries(kind)
  const acquired = materialSpecs.map((spec) => acquireMaterial(spec))

  geometries.forEach((geometry, index) => {
    const mesh = new THREE.Mesh(geometry, acquired[index]!.material)
    mesh.castShadow = false
    mesh.receiveShadow = true
    group.add(mesh)
  })

  const emissiveMaterial =
    emissiveIndex !== undefined ? acquired[emissiveIndex]!.material : undefined
  let disposed = false

  return {
    group,
    update: (_elapsedGameSeconds: number, daylight: number) => {
      if (!disposed && emissiveMaterial) {
        emissiveMaterial.emissiveIntensity = 0.1 + (1 - daylight) * 1.7
      }
    },
    dispose: () => {
      if (disposed) return
      disposed = true
      releaseGeometries(kind)
      acquired.forEach(({ key }) => releaseMaterial(key))
    },
  }
}

/** 创建可配置配色的排队栏杆（两根立柱 + 下垂围绳），共享合并几何与材质池。 */
export function createQueueRail(
  palette: QueueRailPalette,
  name = 'street-kit-queue-rail',
): StreetKitInstance {
  const roughness = palette.roughness ?? DEFAULT_ROUGHNESS
  return assemblePiece(
    'queue-rail',
    [
      { color: palette.post, roughness },
      { color: palette.rope, roughness },
    ],
    name,
  )
}

/** 创建可配置配色的低矮彩旗围栏（双立柱 + 上下横栏 + 栅条 + 交错彩旗），共享合并几何与材质池。 */
export function createLowFence(
  palette: LowFencePalette,
  name = 'street-kit-low-fence',
): StreetKitInstance {
  const roughness = palette.roughness ?? DEFAULT_ROUGHNESS
  return assemblePiece(
    'low-fence',
    [
      { color: palette.post, roughness },
      { color: palette.accent, roughness },
      { color: palette.secondary, roughness },
    ],
    name,
  )
}

/** 创建可配置配色的路边串灯（高立柱 + 垂线 + 12 枚夜间自发光灯泡），共享合并几何与材质池。 */
export function createStringLights(
  palette: StringLightsPalette,
  name = 'street-kit-string-lights',
): StreetKitInstance {
  const roughness = palette.roughness ?? DEFAULT_ROUGHNESS
  return assemblePiece(
    'string-lights',
    [
      { color: palette.post, roughness },
      {
        color: palette.bulb,
        roughness,
        emissive: palette.bulbEmissive ?? DEFAULT_BULB_EMISSIVE,
      },
    ],
    name,
    1,
  )
}

/** 返回当前共享几何与材质池占用统计（主要用于测试验证无泄漏）。 */
export function getStreetKitPoolStats(): {
  readonly geometryEntries: number
  readonly materialEntries: number
} {
  return {
    geometryEntries: geometryPool.size,
    materialEntries: materialPool.size,
  }
}
