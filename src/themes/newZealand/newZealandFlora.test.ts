import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { LAKES, lakeContains } from './newZealandLakes'
import { buildFloraGeometries, collectFlora, createFlora, worldToCell } from './newZealandFlora'
import { HILL_FIELDS, classifyCell, hillHeightAt, isNorthIslandLand } from './newZealandTerrain'

const open = { exclude: () => false, onLand: () => true }

describe('新西兰植被', () => {
  const plants = collectFlora(open)

  it('植被只长在景观地面上：没有任何一株落在可建造格或水里', () => {
    for (const plant of plants) {
      const { x, y } = worldToCell(plant.x, plant.z)
      expect(['background', 'protected'], `(${x},${y}) ${plant.kind}`).toContain(classifyCell(x, y))
    }
  })

  it('南北岛树种不同：北岛丘陵以原生灌木与树蕨为主，南岛以杨树、梣树与簇草为主', () => {
    const northBush = plants.filter(
      (plant) => plant.kind === 'bush' && isNorthIslandLand(...cellOf(plant)),
    ).length
    const southBush = plants.filter(
      (plant) => plant.kind === 'bush' && !isNorthIslandLand(...cellOf(plant)),
    ).length
    expect(northBush).toBeGreaterThan(southBush * 3)
    const southPoplars = plants.filter(
      (plant) => plant.kind === 'poplar' && !isNorthIslandLand(...cellOf(plant)),
    ).length
    const northPoplars =
      plants.length - plants.filter((plant) => plant.kind !== 'poplar').length - southPoplars
    expect(southPoplars).toBeGreaterThan(40)
    expect(northPoplars).toBe(0)
  })

  it('成簇分布而不是均匀撒点：邻域密度的离散度明显高于均匀随机', () => {
    // 把植被落到 8×8 的格子里数数。均匀随机时方差 ≈ 均值；成簇时方差远大于均值。
    const bins = new Map<string, number>()
    for (const plant of plants) {
      const { x, y } = worldToCell(plant.x, plant.z)
      const key = `${Math.floor(x / 8)}:${Math.floor(y / 8)}`
      bins.set(key, (bins.get(key) ?? 0) + 1)
    }
    const counts = [...bins.values()]
    const mean = counts.reduce((sum, value) => sum + value, 0) / counts.length
    const variance = counts.reduce((sum, value) => sum + (value - mean) ** 2, 0) / counts.length
    expect(variance / mean).toBeGreaterThan(2.5)
  })

  it('每个树种是一份合并几何，带顶点色，且有足够的体积', () => {
    const geometries = buildFloraGeometries()
    for (const [kind, geometry] of Object.entries(geometries)) {
      expect(geometry.getAttribute('color'), kind).toBeDefined()
      geometry.computeBoundingBox()
      const size = geometry.boundingBox!.getSize(new THREE.Vector3())
      expect(size.y, `${kind} 太矮`).toBeGreaterThan(1.4)
    }
    geometries.bush.computeBoundingBox()
    // 灌木冠要够宽才能连成林冠。
    expect(geometries.bush.boundingBox!.getSize(new THREE.Vector3()).x).toBeGreaterThan(4.5)
  })

  it('实例带色差；灌木林冠静止，其余的会在风里摆动', () => {
    const flora = createFlora(0.42, open)
    const swaying = flora.root.children.find((child) => child.userData.isSwayGroup)!
    const canopy = flora.root.children.find((child) => !child.userData.isSwayGroup)!
    expect(swaying.children.length).toBeGreaterThanOrEqual(5)
    expect(canopy.children.map((child) => child.name)).toEqual(['bush'])
    const bush = canopy.children[0] as THREE.InstancedMesh
    expect(bush.instanceColor).not.toBeNull()
    const first = new THREE.Color()
    const second = new THREE.Color()
    bush.getColorAt(0, first)
    bush.getColorAt(1, second)
    expect(first.equals(second)).toBe(false)
    flora.root.traverse((object) => {
      if (object instanceof THREE.InstancedMesh) object.geometry.dispose()
    })
    flora.material.dispose()
  })
})

describe('丘陵与湖泊', () => {
  it('丘陵高度场不会隆到湖面上', () => {
    for (const lake of LAKES) {
      for (let x = -40; x <= 140; x += 2) {
        for (let z = -40; z <= 300; z += 2) {
          if (!lakeContains(lake, x, z)) continue
          expect(hillHeightAt(x, z), `${lake.id} (${x},${z}) 被丘陵压住`).toBe(0)
        }
      }
    }
    expect(HILL_FIELDS.length).toBeGreaterThanOrEqual(12)
  })
})

function cellOf(plant: { x: number; z: number }): [number, number] {
  const { x, y } = worldToCell(plant.x, plant.z)
  return [x, y]
}
