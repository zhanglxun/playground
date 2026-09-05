import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import {
  MIN_SHADOW_CASTER_SIZE,
  SHADOW_TEXEL_WORLD_SIZE,
  pruneSubTexelShadowCasters,
} from './shadowBudget'

function caster(width: number, height: number, depth: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    new THREE.MeshStandardMaterial(),
  )
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

describe('阴影投射预算', () => {
  it('一个阴影纹素约 0.137 世界单位，阈值是它的两倍', () => {
    expect(SHADOW_TEXEL_WORLD_SIZE).toBeCloseTo(0.137, 3)
    expect(MIN_SHADOW_CASTER_SIZE).toBeCloseTo(0.273, 3)
  })

  it('比两个纹素还小的部件不再投影，够大的原样保留', () => {
    const root = new THREE.Group()
    const rivet = caster(0.06, 0.06, 0.06)
    const roof = caster(4, 0.4, 4)
    root.add(rivet, roof)

    expect(pruneSubTexelShadowCasters(root)).toBe(1)
    expect(rivet.castShadow).toBe(false)
    expect(roof.castShadow).toBe(true)
  })

  it('薄片按次小边判定，不会因为最小边接近零就被误摘', () => {
    const root = new THREE.Group()
    // 旗帜：厚度几乎为零，但两米见方，阴影是一块清楚的面
    const flag = caster(0.02, 2, 2)
    // 签子：只有长度够，横截面在两个方向上都小于一个纹素
    const stick = caster(0.05, 3, 0.05)
    root.add(flag, stick)

    expect(pruneSubTexelShadowCasters(root)).toBe(1)
    expect(flag.castShadow).toBe(true)
    expect(stick.castShadow).toBe(false)
  })

  it('父级缩放算进世界尺度：小几何被放大后照样投影', () => {
    const root = new THREE.Group()
    const scaled = new THREE.Group()
    scaled.scale.setScalar(20)
    const tiny = caster(0.05, 0.05, 0.05)
    scaled.add(tiny)
    root.add(scaled)

    expect(pruneSubTexelShadowCasters(root)).toBe(0)
    expect(tiny.castShadow).toBe(true)
  })

  it('`InstancedMesh` 无论多小都不摘——整批只占一次提交', () => {
    const root = new THREE.Group()
    const grains = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.04, 0.04, 0.04),
      new THREE.MeshStandardMaterial(),
      500,
    )
    grains.castShadow = true
    root.add(grains)

    expect(pruneSubTexelShadowCasters(root)).toBe(0)
    expect(grains.castShadow).toBe(true)
  })

  it('只动 castShadow，receiveShadow 一个都不碰', () => {
    const root = new THREE.Group()
    const rivet = caster(0.06, 0.06, 0.06)
    root.add(rivet)

    pruneSubTexelShadowCasters(root)
    expect(rivet.castShadow).toBe(false)
    expect(rivet.receiveShadow).toBe(true)
  })
})
