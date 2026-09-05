import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { summarizeSceneCost } from './sceneCost'

const box = () => new THREE.BoxGeometry(1, 1, 1)

describe('summarizeSceneCost', () => {
  it('把一个实例化网格算作一次 draw call，无论它有多少实例', () => {
    const root = new THREE.Group()
    root.add(new THREE.InstancedMesh(box(), new THREE.MeshStandardMaterial(), 500))

    const summary = summarizeSceneCost(root)
    expect(summary.drawCalls).toBe(1)
    expect(summary.instances).toBe(500)
    // 12 个三角面 × 500 个实例。
    expect(summary.triangles).toBe(6_000)
  })

  it('同样的 500 个独立 Mesh 会产生 500 次 draw call —— 实例化买的就是这个差值', () => {
    const root = new THREE.Group()
    const geometry = box()
    const material = new THREE.MeshStandardMaterial()
    for (let index = 0; index < 500; index += 1) root.add(new THREE.Mesh(geometry, material))

    const summary = summarizeSceneCost(root)
    expect(summary.drawCalls).toBe(500)
    // 几何体和材质是共享的，去重后各只有一个。
    expect(summary.geometries).toBe(1)
    expect(summary.materials).toBe(1)
  })

  it('材质数组按组拆成多次提交', () => {
    const root = new THREE.Group()
    root.add(
      new THREE.Mesh(box(), [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial()]),
    )

    expect(summarizeSceneCost(root).drawCalls).toBe(2)
  })

  it('隐藏子树不计入成本，但仍计入对象总数', () => {
    const root = new THREE.Group()
    const hidden = new THREE.Group()
    hidden.visible = false
    hidden.add(new THREE.Mesh(box(), new THREE.MeshStandardMaterial()))
    root.add(hidden)
    root.add(new THREE.Mesh(box(), new THREE.MeshStandardMaterial()))

    const summary = summarizeSceneCost(root)
    expect(summary.drawCalls).toBe(1)
    expect(summary.meshes).toBe(1)
    // root + hidden 组 + 组内 mesh + 可见 mesh。
    expect(summary.objects).toBe(4)
  })

  it('Group 等非渲染节点不产生 draw call', () => {
    const root = new THREE.Group()
    root.add(new THREE.Group().add(new THREE.Group()))

    const summary = summarizeSceneCost(root)
    expect(summary.drawCalls).toBe(0)
    expect(summary.triangles).toBe(0)
    expect(summary.objects).toBe(3)
  })

  it('点与线各算一次 draw call，但不贡献三角面', () => {
    const root = new THREE.Group()
    root.add(new THREE.Points(box(), new THREE.PointsMaterial()))

    const summary = summarizeSceneCost(root)
    expect(summary.drawCalls).toBe(1)
    expect(summary.triangles).toBe(0)
    expect(summary.meshes).toBe(0)
  })
})
