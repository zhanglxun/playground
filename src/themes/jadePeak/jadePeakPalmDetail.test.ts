import * as THREE from 'three'
import { expect, it } from 'vitest'
import { summarizeSceneCost } from '../../rendering/sceneCost'
import { JADE_PEAK_THEME } from './jadePeakTheme'

it('switches the same editable palms between distant and close detail without extra visible batches', () => {
  const world = JADE_PEAK_THEME.createWorld(JADE_PEAK_THEME.world)
  const lods: THREE.LOD[] = []
  world.root.traverse((node) => {
    if (node instanceof THREE.LOD) lods.push(node)
  })
  const camera = new THREE.OrthographicCamera(-20, 20, 20, -20, 0.1, 2000)
  try {
    world.root.updateMatrixWorld(true)
    camera.position.set(235, 197, -170)
    camera.updateMatrixWorld(true)
    camera.zoom = 1
    lods.forEach((lod) => lod.update(camera))
    const far = summarizeSceneCost(world.root)
    // 10 丛可移动椰林 + 小舍庭院等各自一批；0.6.1 C7 礁环沙洲椰丛（静态，挂在椰林根下）多 1 批。
    expect(lods).toHaveLength(14)
    // 与 jadePeakTerrain.test 的整岛预算同步（2026-09-29 0.6.1 沙洲椰丛等，见那里的说明）。
    expect(far.triangles).toBeLessThan(360000)
    camera.zoom = 20
    lods.forEach((lod) => lod.update(camera))
    const close = summarizeSceneCost(world.root)
    expect(close.drawCalls).toBe(far.drawCalls)
    expect(close.materials).toBe(far.materials)
    expect(close.triangles).toBeGreaterThan(far.triangles)
    // Near-only detail allowance; the full-island budget remains unchanged.
    // 0.6.1：沙洲椰丛也装了近景细节，实测 390,725；上限留约 1.3k 余量。
    expect(close.triangles).toBeLessThan(392000)
    for (const lod of lods) {
      expect(lod.levels.filter(({ object }) => object.visible)).toHaveLength(1)
      const high = lod.levels[0]!.object as THREE.InstancedMesh
      const low = lod.levels[1]!.object as THREE.InstancedMesh
      expect(high.instanceMatrix).toBe(low.instanceMatrix)
      expect(high.instanceColor).toBe(low.instanceColor)
    }
    camera.zoom = 1
    lods.forEach((lod) => lod.update(camera))
    expect(summarizeSceneCost(world.root).triangles).toBe(far.triangles)
  } finally {
    world.dispose()
  }
})
