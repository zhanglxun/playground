import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import {
  CARNIVAL_STREET_KIT_PALETTE,
  createLowFence,
  createQueueRail,
  createStringLights,
  getStreetKitPoolStats,
} from './streetKit'

function collectMeshes(group: THREE.Group): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = []
  group.traverse((object) => {
    if (object instanceof THREE.Mesh) meshes.push(object)
  })
  return meshes
}

describe('streetKit 设施周边共用件', () => {
  it('同类件复用合并几何与相同配色的材质，不重复新建', () => {
    const palette = { post: 0xf4f0e6, rope: 0x265d8f }
    const a = createQueueRail(palette, 'harbour-queue-a')
    const b = createQueueRail(palette, 'harbour-queue-b')
    const c = createQueueRail({ post: 0xf4f0e6, rope: 0xc0392b }, 'harbour-queue-c')
    try {
      const meshesA = collectMeshes(a.group)
      const meshesB = collectMeshes(b.group)
      const meshesC = collectMeshes(c.group)

      expect(meshesA).toHaveLength(2)
      // 同类件共享合并后的几何
      expect(meshesA[0]!.geometry).toBe(meshesB[0]!.geometry)
      expect(meshesA[1]!.geometry).toBe(meshesB[1]!.geometry)
      expect(meshesA[0]!.geometry).toBe(meshesC[0]!.geometry)
      expect(meshesA[1]!.geometry).toBe(meshesC[1]!.geometry)

      // 同色材质共享，不同色材质独立
      expect(meshesA[0]!.material).toBe(meshesB[0]!.material)
      expect(meshesA[1]!.material).toBe(meshesB[1]!.material)
      expect(meshesA[0]!.material).toBe(meshesC[0]!.material)
      expect(meshesA[1]!.material).not.toBe(meshesC[1]!.material)
    } finally {
      a.dispose()
      b.dispose()
      c.dispose()
    }
    expect(getStreetKitPoolStats()).toEqual({ geometryEntries: 0, materialEntries: 0 })
  })

  it('自定义配色正确应用到矮围栏与串灯，且 dispose 具备幂等与引用计数保护', () => {
    const fence = createLowFence(
      { post: 0x2b4c7e, accent: 0xf2f0eb, secondary: 0x5c8ab5 },
      'sydney-low-fence',
    )
    const lightsA = createStringLights(
      { post: 0x2b4c7e, bulb: 0xfff8dc, bulbEmissive: 0xffc864 },
      'sydney-lights-a',
    )
    const lightsB = createStringLights(
      { post: 0x2b4c7e, bulb: 0xfff8dc, bulbEmissive: 0xffc864 },
      'sydney-lights-b',
    )

    try {
      const fenceColors = collectMeshes(fence.group).map((mesh) =>
        (mesh.material as THREE.MeshStandardMaterial).color.getHex(),
      )
      expect(fenceColors).toEqual([0x2b4c7e, 0xf2f0eb, 0x5c8ab5])

      // 矮围栏与串灯的同色立柱也共享材质
      expect(collectMeshes(fence.group)[0]!.material).toBe(
        collectMeshes(lightsA.group)[0]!.material,
      )

      const bulbMat = collectMeshes(lightsB.group)[1]!.material as THREE.MeshStandardMaterial
      expect(bulbMat.emissive.getHex()).toBe(0xffc864)

      // 释放 A（含重复调用）不影响 B 继续工作
      lightsA.dispose()
      lightsA.dispose()
      expect(getStreetKitPoolStats().geometryEntries).toBe(2)

      lightsB.update(0, 0)
      expect(bulbMat.emissiveIntensity).toBeCloseTo(1.8, 5)
      lightsB.update(0, 1)
      expect(bulbMat.emissiveIntensity).toBeCloseTo(0.1, 5)
    } finally {
      fence.dispose()
      lightsB.dispose()
    }

    expect(getStreetKitPoolStats()).toEqual({ geometryEntries: 0, materialEntries: 0 })
  })

  it('嘉年华默认调色板常量保持原色值', () => {
    expect(CARNIVAL_STREET_KIT_PALETTE).toEqual({
      post: 0xffcc5c,
      accent: 0xef7c78,
      secondary: 0x52b9cf,
      bulb: 0xfff0cf,
      bulbEmissive: 0xffd77e,
      roughness: 0.65,
    })
  })
})
