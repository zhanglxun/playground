import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import {
  COVE_ISLANDS,
  CoveModelContext,
  islandHeight,
  shorePoint,
  shoreRadius,
} from './coveGeometry'
import { buildBoat, buildPalms, buildReef, buildGardenPlants } from './coveAssets'
import { CORAL_COVE_LANDMARKS } from './coralCoveLandmarks'

function polygonArea(points: readonly (readonly [number, number])[]): number {
  return (
    Math.abs(
      points.reduce((sum, p, i) => {
        const q = points[(i + 1) % points.length]!
        return sum + p[0] * q[1] - q[0] * p[1]
      }, 0),
    ) / 2
  )
}

describe('coral cove dual-island terrain and stable asset grounding', () => {
  it('scales land area, not building dimensions, by exactly 1.30 and 1.04', () => {
    const angles = Array.from({ length: 2048 }, (_, i) => (i / 2048) * Math.PI * 2)
    const original = polygonArea(
      angles.map((a) => [Math.cos(a) * shoreRadius(a), Math.sin(a) * shoreRadius(a) * 0.88]),
    )
    const areas = COVE_ISLANDS.map((island) =>
      polygonArea(angles.map((a) => shorePoint(a, island))),
    )
    expect(areas[0]! / original).toBeCloseTo(1.3, 10)
    expect(areas[1]! / original).toBeCloseTo(1.04, 10)
    expect(areas[1]! / areas[0]!).toBeCloseTo(0.8, 10)
    for (const island of COVE_ISLANDS)
      for (const a of angles.filter((_, i) => i % 16 === 0)) {
        const [x, z] = shorePoint(a, island)
        expect(islandHeight(x, z)).toBeCloseTo(0, 10)
      }
  })

  it('leaves a submerged channel between offset islands', () => {
    expect(COVE_ISLANDS[1].center[0]).not.toBe(0)
    expect(COVE_ISLANDS[1].center[1]).not.toBe(0)
    expect(islandHeight(-12.5, -9)).toBeLessThan(-1)
    expect(islandHeight(-34, -25)).toBe(1.35)
    expect(islandHeight(0, 0)).toBe(1.35)
  })

  it('keeps the secondary vegetation over the secondary island and leaves about one main-island width of water', () => {
    // 副岛地形是静态的（COVE_ISLANDS），编辑器只能移动它上面的植被组；植被逐件经 onGround
    // 贴地、落水即不生成，所以地标可以偏离地形中心（2026-09-16 编辑器里拖过一次），
    // 但地标中心必须仍在副岛陆地上，否则整组植被会被静默清空。
    const secondary = CORAL_COVE_LANDMARKS.find((p) => p.id === 'cove-secondary')!
    expect(islandHeight(secondary.position[0], secondary.position[2])).toBeGreaterThan(1)
    const [cx, cz] = COVE_ISLANDS[1].center
    expect(Math.hypot(secondary.position[0] - cx, secondary.position[2] - cz)).toBeLessThan(5)
    const boundaries = COVE_ISLANDS.map((island) =>
      Array.from({ length: 180 }, (_, i) => shorePoint((i * Math.PI) / 90, island)),
    )
    let gap = Infinity
    for (const a of boundaries[0]!)
      for (const b of boundaries[1]!) gap = Math.min(gap, Math.hypot(a[0] - b[0], a[1] - b[1]))
    expect(gap).toBeGreaterThan(20)
    expect(gap).toBeLessThan(25)
  })

  it.each(['palms', 'reef', 'flowers'])(
    'keeps %s move/rotate/scale projection identical on reload',
    (kind) => {
      const create = (moved: boolean) => {
        const ctx = new CoveModelContext(),
          root = new THREE.Group()
        root.position.set(-12.5, 0, 1.5)
        root.rotation.y = 0.35
        const move = () => {
          root.position.set(-13.5, 0.3, 2.5)
          root.rotation.y = 0.7
          root.scale.set(1.2, 0.9, 1.1)
        }
        if (moved) move()
        if (kind === 'palms') buildPalms(ctx, root)
        else if (kind === 'flowers') buildGardenPlants(ctx, root, 'board')
        else buildReef(ctx, root, 7)
        ctx.flush()
        if (!moved) {
          move()
          ctx.updateGrounding()
        }
        const matrices: number[] = []
        root.traverse((o) => {
          if (o instanceof THREE.InstancedMesh) matrices.push(...o.instanceMatrix.array)
        })
        return { ctx, matrices }
      }
      const live = create(false),
        reload = create(true)
      expect(live.matrices).toEqual(reload.matrices)
      expect(live.matrices.every(Number.isFinite)).toBe(true)
      live.ctx.dispose()
      reload.ctx.dispose()
    },
  )

  it('reprojects anchors but preserves the editor elevation offset and model scale', () => {
    const ctx = new CoveModelContext(),
      root = new THREE.Group()
    ctx.onGround(0, 0, () => ctx.add(root, ctx.box, 0xffffff, [0, 0.5, 0]))
    ctx.flush()
    root.position.set(-13, 0.25, 0)
    root.scale.setScalar(2)
    ctx.updateGrounding()
    const matrix = new THREE.Matrix4()
    ;(root.children[0] as THREE.InstancedMesh).getMatrixAt(0, matrix)
    const center = new THREE.Vector3().setFromMatrixPosition(matrix).applyMatrix4(root.matrixWorld)
    expect(center.y).toBeCloseTo(islandHeight(-13, 0) + 0.25 + 1, 6)
    ctx.dispose()
  })

  it('builds an empty boat without the old head, torso or hat instances', () => {
    const ctx = new CoveModelContext(),
      root = new THREE.Group()
    buildBoat(ctx, root)
    ctx.flush()
    expect(
      root.children.some((o) => o instanceof THREE.InstancedMesh && o.geometry === ctx.round),
    ).toBe(false)
    const cylinders = root.children.find(
      (o) => o instanceof THREE.InstancedMesh && o.geometry === ctx.cylinder,
    ) as THREE.InstancedMesh
    expect(cylinders.count).toBe(1) // flagpole only
    ctx.dispose()
  })
})
