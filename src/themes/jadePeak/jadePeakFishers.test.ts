import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { jadeBiteState } from './jadePeakFishers'
import { JADE_PEAK_THEME } from './jadePeakTheme'

function mesh(root: THREE.Object3D, name: string): THREE.InstancedMesh {
  const found = root.getObjectByName(name)
  if (!(found instanceof THREE.InstancedMesh)) throw new Error(`缺少 ${name}`)
  return found
}

function positionOf(pool: THREE.InstancedMesh, index: number): THREE.Vector3 {
  const matrix = new THREE.Matrix4()
  pool.getMatrixAt(index, matrix)
  return new THREE.Vector3().setFromMatrixPosition(matrix)
}

describe('jade fishing life (P6-1 ~ P6-4)', () => {
  it('bites rarely and never makes both anglers strike at once', () => {
    let striking = 0
    let bothAtOnce = 0
    for (let t = 0; t < 1200; t += 0.25) {
      const a = jadeBiteState(t, 50, 11).lift > 0.5
      const b = jadeBiteState(t, 50, 36).lift > 0.5
      if (a) striking++
      if (a && b) bothAtOnce++
    }
    // 扬竿只占周期的一小段——大部分时间人是安静的。
    expect(striking / (1200 / 0.25)).toBeLessThan(0.12)
    expect(bothAtOnce).toBe(0)
  })

  it('keeps the float on the water, the line between rod tip and float, and the fish under water', () => {
    const world = JADE_PEAK_THEME.createWorld(JADE_PEAK_THEME.world)
    const floats = mesh(world.root, '渔民 · 浮漂')
    const lines = mesh(world.root, '渔民 · 鱼线')
    const fishes = mesh(world.root, '渔民 · 咬钩的鱼')
    expect(floats.count).toBe(2)
    for (let t = 0; t < 110; t += 0.5) {
      world.update(t)
      for (let i = 0; i < floats.count; i++) {
        const float = positionOf(floats, i)
        expect(float.y).toBeLessThan(0.1)
        expect(float.y).toBeGreaterThan(-0.25)
        const matrix = new THREE.Matrix4()
        lines.getMatrixAt(i, matrix)
        const scale = new THREE.Vector3().setFromMatrixScale(matrix)
        expect(scale.y).toBeGreaterThan(0.2)
        fishes.getMatrixAt(i, matrix)
        if (new THREE.Vector3().setFromMatrixScale(matrix).x > 0.01)
          expect(new THREE.Vector3().setFromMatrixPosition(matrix).y).toBeLessThan(0)
      }
    }
    world.dispose()
  })

  it('seats one angler inside a waterhouse landmark so the editor carries him along', () => {
    const world = JADE_PEAK_THEME.createWorld(JADE_PEAK_THEME.world)
    const floats = mesh(world.root, '渔民 · 浮漂')
    const houses: THREE.Object3D[] = []
    world.root.traverse((o) => {
      if (String(o.userData.sceneElementId ?? '').startsWith('jade-waterhouse-')) houses.push(o)
    })
    world.update(0)
    const before = positionOf(floats, 0)
    for (const house of houses) house.position.x += 10
    world.update(0)
    expect(positionOf(floats, 0).x - before.x).toBeCloseTo(10, 1)
    world.dispose()
  })
})
