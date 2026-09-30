import { readFile } from 'node:fs/promises'
import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { CLIFF_FORTRESS_THEME as theme } from './cliffFortressTheme'
import { CLIFF_LAYOUT, containsPoint, terrainAt } from './cliffFortressTerrain'
import { validateThemePack } from '../validateThemePack'
import { summarizeSceneCost } from '../../rendering/sceneCost'
import { createCliffFortressWorld } from './createCliffFortressWorld'
import { loadCliffMeshBatches } from './cliffFortressMeshAsset'

// `src/testSetup.ts` 已经把 `public/` 当静态服务器，这里直接走真实加载路径
// （GLTFLoader + KHR_mesh_quantization 解码），和浏览器一致。

/** 建好世界并等异步网格挂齐——`createWorld` 同步返回，地形稍后才到。 */
async function buildWorld(definition = theme.world) {
  const world = createCliffFortressWorld(definition)
  await world.ready
  world.root.updateMatrixWorld(true)
  return world
}

describe('cliff fortress draft', () => {
  it('has a valid isolated theme contract and forbids water, runway, cliff rim and scenic islands', () => {
    expect(() => validateThemePack(theme)).not.toThrow()
    expect(terrainAt(100, 100)).toBe('water')
    expect(terrainAt(CLIFF_LAYOUT.runway[0]!, CLIFF_LAYOUT.runway[1]!)).not.toBe('buildable')
    expect(terrainAt(53, 27)).toBe('background')
    expect(terrainAt(0, -85)).toBe('background')
    expect(terrainAt(-12, 43)).not.toBe('buildable')
    expect(terrainAt(7, -15)).toBe('buildable')
    // The former inner cape bulge is now open bay water.
    expect(containsPoint(5, 40, CLIFF_LAYOUT.main)).toBe(false)
    expect(containsPoint(-16, 44, CLIFF_LAYOUT.main)).toBe(true)
    expect(containsPoint(23, 89, CLIFF_LAYOUT.main)).toBe(true)
  })

  it('decodes nondegenerate indexed faces with finite unit normals from the glb', async () => {
    const batches = await loadCliffMeshBatches()
    expect(batches.length).toBeGreaterThan(0)
    for (const batch of batches) {
      const position = batch.geometry.attributes.position!
      const normal = batch.geometry.attributes.normal!
      const color = batch.geometry.attributes.color!
      expect(normal.count).toBe(position.count)
      expect(color.count).toBe(position.count)
      expect(Array.from(position.array).every(Number.isFinite)).toBe(true)
      const index = batch.geometry.index!
      const a = new THREE.Vector3(),
        v = new THREE.Vector3(),
        w = new THREE.Vector3()
      for (let i = 0; i < index.count; i += 3) {
        a.fromBufferAttribute(position, index.getX(i))
        v.fromBufferAttribute(position, index.getX(i + 1))
        w.fromBufferAttribute(position, index.getX(i + 2))
        expect(v.sub(a).cross(w.sub(a)).lengthSq(), batch.group).toBeGreaterThan(1e-12)
      }
      for (let i = 0; i < normal.count; i++)
        expect(new THREE.Vector3().fromBufferAttribute(normal, i).length()).toBeCloseTo(1, 2)
      // 顶点色是 uint8 归一化，解码后必须落在 0..1，不能漏出原始整数。
      let brightest = 0
      for (const channel of color.array) brightest = Math.max(brightest, channel)
      expect(brightest, `${batch.group} vertex colour range`).toBeLessThanOrEqual(1)
    }
    for (const batch of batches) batch.geometry.dispose()
  })

  it('ships the runtime mesh outside the JS bundle and keeps it small', async () => {
    const file = await readFile(
      new URL('../../../public/models/cliff-fortress.glb', import.meta.url),
    )
    // 曾经是 18.9 MB 的 JSON `import`（gzip 2.66 MB，构建大分块警告）。
    expect(file.byteLength).toBeLessThan(2 * 1024 * 1024)
    expect(file.subarray(0, 4).toString('ascii')).toBe('glTF')
  })

  it('supports the mainland, the lighthouse cape and the outer island with code terrain', async () => {
    const world = await buildWorld()
    const terrain = world.root.children.find((o) => o.userData.sceneElementId === 'cliff-terrain')!
    for (const [x, z] of [
      [10, -35],
      [-12, 43],
      [0, -85],
    ]) {
      const hits = new THREE.Raycaster(
        new THREE.Vector3(x, 30, z),
        new THREE.Vector3(0, -1, 0),
        0,
        40,
      ).intersectObjects(
        world.root.children.filter((o) =>
          ['cliff-terrain', 'cliff-lighthouse', 'cliff-fort'].includes(o.userData.sceneElementId),
        ),
        true,
      )
      expect(hits.length, `baseline support at ${x},${z}`).toBeGreaterThan(0)
    }
    expect(
      new THREE.Raycaster(
        new THREE.Vector3(-40, 30, -35),
        new THREE.Vector3(0, -1, 0),
        0,
        40,
      ).intersectObject(terrain, true),
    ).toHaveLength(0)
    world.dispose()
  })

  it('preserves landmark transforms, bounded water animation and single-owner disposal', async () => {
    const world = await buildWorld()
    const ids = new Map<string, THREE.Object3D>()
    world.root.traverse((o) => {
      if (o.userData.sceneElementId) {
        expect(ids.has(o.userData.sceneElementId)).toBe(false)
        ids.set(o.userData.sceneElementId, o)
      }
    })
    for (const p of theme.world.landmarks)
      expect(ids.get(p.id)!.position.toArray()).toEqual(p.position)
    expect([...ids.keys()].sort()).toEqual(
      [...theme.scene.landmarks, ...theme.scene.ambientElements].map((o) => o.id).sort(),
    )
    const cost = summarizeSceneCost(world.root)
    console.info('CLIFF_SCENE_COST', JSON.stringify(cost))
    // 0.9.0 R1 构成：代码地形 9,263（三块平顶 + 崖面）+ 海 15,658 + 崖顶岩盘 3,399 + 旧网格占位
    // （灯塔 3,028 / 要塞 592 / 折桥 1,388）+ 村落 662 + 双翼机 834，共约 35k。
    // 旧 Blender 地形是 49,153 面；R3 石柱崖面会把地形这一项抬上去，最终预算见计划 §3.3。
    expect(cost.drawCalls).toBeLessThanOrEqual(86)
    expect(cost.triangles).toBeLessThanOrEqual(76_000)
    expect(cost.materials).toBeLessThanOrEqual(32)
    world.update(0)
    world.update(240)
    world.update(NaN)
    expect(summarizeSceneCost(world.root)).toEqual(cost)
    world.root.traverse((o) => {
      if (o instanceof THREE.Mesh)
        expect(Array.from(o.geometry.attributes.position!.array).every(Number.isFinite)).toBe(true)
    })
    const resources = new Set<THREE.BufferGeometry | THREE.Material>()
    world.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        resources.add(o.geometry)
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) resources.add(m)
      }
    })
    const spies = [...resources].map((r) => vi.spyOn(r, 'dispose'))
    world.dispose()
    world.dispose()
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1)
    expect(world.root.children).toHaveLength(0)
  })

  it('releases late-arriving geometry when disposed before the mesh finishes loading', async () => {
    const world = createCliffFortressWorld(theme.world)
    world.dispose()
    await world.ready
    // 加载回调看到已销毁就地释放，不往空树上挂东西。
    expect(world.root.children).toHaveLength(0)
  })

  it('leaves the planned bay boat area and exit lane free of above-water geometry', async () => {
    const world = await buildWorld()
    const solid = world.root.children.filter((o) => o.userData.sceneElementId !== 'cliff-water')
    for (const [x, z] of [[3, 26], ...CLIFF_LAYOUT.bay.approachLane] as [number, number][]) {
      for (const [dx, dz] of [
        [0, 0],
        [-1.5, 0],
        [1.5, 0],
        [0, -1.5],
        [0, 1.5],
      ] as const) {
        const hits = new THREE.Raycaster(
          new THREE.Vector3(x + dx, 30, z + dz),
          new THREE.Vector3(0, -1, 0),
          0,
          30,
        ).intersectObjects(solid, true)
        expect(
          hits.filter((h) => h.point.y > 0.1),
          `boat clearance ${x + dx},${z + dz}`,
        ).toHaveLength(0)
      }
    }
    world.dispose()
  })

  it('parks the aircraft at the village end of the runway', async () => {
    const world = await buildWorld()
    const aircraft = world.root.getObjectByName('Biplane')!
    const position = aircraft.getWorldPosition(new THREE.Vector3())
    expect(position.z).toBeGreaterThan(CLIFF_LAYOUT.runway[1]!)
    expect(Math.abs(position.x - CLIFF_LAYOUT.runway[0]!)).toBeLessThan(1)
    world.dispose()
  })

  it('applies edited landmark placements to group-local exported geometry', async () => {
    const world = await buildWorld({
      ...theme.world,
      landmarks: theme.world.landmarks.map((p) =>
        p.id === 'cliff-lighthouse'
          ? { ...p, position: [-8, 8, 42] as const, rotationY: 0.4, scale: 1.1 }
          : p,
      ),
    })
    const tower = world.root.children.find((o) => o.userData.sceneElementId === 'cliff-lighthouse')!
    expect(tower.position.toArray()).toEqual([-8, 8, 42])
    expect(tower.rotation.y).toBe(0.4)
    expect(tower.scale.x).toBe(1.1)
    world.dispose()
  })
})
