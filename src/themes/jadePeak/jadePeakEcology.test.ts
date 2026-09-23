import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import {
  buildJadeEcology,
  jadeEcologyCensus,
  JADE_BIRD_BOB,
  JADE_BIRD_PATHS,
  JADE_SHOAL_SITES,
  JADE_TURTLE_PATHS,
} from './jadePeakEcology'
import { jadePeakHeight, shapedRadius } from './jadePeakTerrain'

/**
 * 生态的失败方式是**静默**的：鱼照样被创建、矩阵照样被写，只是全落在沙滩上或
 * 礁环外的深海里，画面上什么都看不到，而任何"有没有报错"的检查都会通过。
 * 所以这里断言的是栖息地，不是"函数跑通了"。
 */
describe('翡翠孤峰生态', () => {
  const census = jadeEcologyCensus()

  it('绝大多数鱼真的在水里，不是摆在沙滩上', () => {
    expect(census.planned).toBeGreaterThan(70)
    // 礁斑噪声会抬高个别落点，允许少量被筛掉，但不能筛掉一大半。
    expect(census.inWater / census.planned).toBeGreaterThan(0.8)
  })

  it('鱼群锚点都在潟湖内，没跑到礁环外的深海', () => {
    for (const site of JADE_SHOAL_SITES) {
      expect(shapedRadius(site.x, site.z), `鱼群 ${site.x},${site.z}`).toBeLessThan(
        census.lagoonOuter,
      )
    }
  })

  it('海龟巡游环全程在水下，不会爬上岸', () => {
    for (const path of JADE_TURTLE_PATHS)
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 24) {
        const x = path.x + Math.cos(a) * path.rx
        const z = path.z + Math.sin(a) * path.rz
        expect(jadePeakHeight(x, z), `龟环 ${path.x},${path.z} @ ${a.toFixed(2)}`).toBeLessThan(0)
      }
  })

  it('海鸟飞行高度始终在地形之上，不会穿山', () => {
    // 鸟的基准高度减去振幅（最低点）仍要高过它经过的地形。峰顶 48。
    for (const path of JADE_BIRD_PATHS)
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 24) {
        const x = path.x + Math.cos(a) * path.rx
        const z = path.z + Math.sin(a) * path.rz
        const y = path.y - JADE_BIRD_BOB
        expect(y, `鸟 ${path.y} @ ${a.toFixed(2)}`).toBeGreaterThan(jadePeakHeight(x, z))
      }
  })

  it('每帧不分配实例池，矩阵只被改写', () => {
    const ctx = new LowPolyModelContext(jadePeakHeight)
    const root = new THREE.Group()
    const update = buildJadeEcology(ctx, root)
    const pools: THREE.InstancedMesh[] = []
    root.traverse((node) => {
      if ((node as THREE.InstancedMesh).isInstancedMesh) pools.push(node as THREE.InstancedMesh)
    })
    expect(pools.length).toBeGreaterThan(0)
    const before = pools.map((m) => m.instanceMatrix.array)
    update(1)
    update(37.5)
    // 同一份 typed array 被原地改写：换了数组就说明每帧在重建池子。
    pools.forEach((m, i) => expect(m.instanceMatrix.array).toBe(before[i]))
    // 所有矩阵都必须是有限值，NaN 会让整批实例消失且不报错。
    for (const mesh of pools)
      for (const value of mesh.instanceMatrix.array) expect(Number.isFinite(value)).toBe(true)
    ctx.dispose()
  })

  it('鱼在整段巡游里都留在水面以下，不会飞到空中', () => {
    const ctx = new LowPolyModelContext(jadePeakHeight)
    const root = new THREE.Group()
    const update = buildJadeEcology(ctx, root)
    let fish: THREE.InstancedMesh | undefined
    let tails: THREE.InstancedMesh | undefined
    root.traverse((node) => {
      if ((node as THREE.InstancedMesh).isInstancedMesh && node.name === '礁鱼 · 身')
        fish = node as THREE.InstancedMesh
      if ((node as THREE.InstancedMesh).isInstancedMesh && node.name === '礁鱼 · 尾')
        tails = node as THREE.InstancedMesh
    })
    expect(fish).toBeDefined()
    expect(tails).toBeDefined()
    const matrix = new THREE.Matrix4()
    const position = new THREE.Vector3()
    fish!.geometry.computeBoundingBox()
    tails!.geometry.computeBoundingBox()
    const bodyBounds = fish!.geometry.boundingBox!
    const tailBounds = tails!.geometry.boundingBox!
    // 锚点入水不代表整条椭圆轨迹入水；必须扫一整个周期。
    for (let t = 0; t < 120; t += 1.5) {
      update(t)
      for (let i = 0; i < fish!.count; i++) {
        fish!.getMatrixAt(i, matrix)
        position.setFromMatrixPosition(matrix)
        const size = matrix.elements[5]!
        expect(position.y + bodyBounds.max.y * size, `t=${t} 第 ${i} 条鱼背鳍出水`).toBeLessThan(0)
        expect(position.y + bodyBounds.min.y * size, `t=${t} 第 ${i} 条鱼腹部陷进海床`).toBeGreaterThan(
          jadePeakHeight(position.x, position.z),
        )
        tails!.getMatrixAt(i, matrix)
        position.setFromMatrixPosition(matrix)
        expect(position.y + tailBounds.max.y * size, `t=${t} 第 ${i} 条鱼尾出水`).toBeLessThan(0)
      }
    }
    ctx.dispose()
  })

  it('时间倒流或跳变不产生 NaN', () => {
    const ctx = new LowPolyModelContext(jadePeakHeight)
    const root = new THREE.Group()
    const update = buildJadeEcology(ctx, root)
    for (const t of [0, 1000, 5, Number.NaN, 12]) update(t)
    root.traverse((node) => {
      const mesh = node as THREE.InstancedMesh
      if (!mesh.isInstancedMesh) return
      for (const value of mesh.instanceMatrix.array) expect(Number.isFinite(value)).toBe(true)
    })
    ctx.dispose()
  })
})
