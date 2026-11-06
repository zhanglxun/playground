import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { ChunkMesh } from './freighterVisuals'
import { MeshKit } from './meshKit'

const square = () => {
  const kit = new MeshKit()
  kit.quad([0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1], '#ffffff')
  return kit
}
const nonZero = (mesh: ChunkMesh) =>
  (mesh.geometry.getAttribute('position').array as Float32Array).some((value) => value !== 0)

describe('货轮那张共用网格的分段', () => {
  it('leaves no ghost behind when a shown chunk is re-keyed and then hidden', () => {
    // 回归：一只箱子被开掉 / 沉掉以后，它那一段会被换成默认颜色的空段。以前换键时没把上一次
    // 摆的顶点清掉，再「收起」又因为"没显示"而直接返回，旧箱子就一直留在画面里、钩不到。
    const mesh = new ChunkMesh()
    const slot = mesh.add(8)
    mesh.build()
    mesh.setKit(slot, square(), 'blue')
    mesh.place(slot, new THREE.Matrix4().makeTranslation(5, 1, 5))
    expect(nonZero(mesh)).toBe(true)
    mesh.setKit(slot, square(), 'default')
    mesh.place(slot, null)
    expect(nonZero(mesh)).toBe(false)
  })

  it('hides a shown chunk with the same key as before', () => {
    const mesh = new ChunkMesh()
    const slot = mesh.add(8)
    mesh.build()
    mesh.setKit(slot, square(), 'blue')
    mesh.place(slot, new THREE.Matrix4().makeTranslation(5, 1, 5))
    mesh.place(slot, null)
    expect(nonZero(mesh)).toBe(false)
  })
})
