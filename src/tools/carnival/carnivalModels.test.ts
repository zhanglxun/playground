import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CARNIVAL_MODELS, buildCarnivalModel } from './carnivalModels'
import { CARNIVAL_MODEL_BUDGETS } from './carnivalModelBudgets'
import { summarizeSceneCost } from '../../rendering/sceneCost'

const EPSILON = 1e-6

describe('carnival preview acceptance', () => {
  for (const model of CARNIVAL_MODELS) {
    it(`${model.key}: ground, silhouette and color-pass budgets`, () => {
      const instance = buildCarnivalModel(model.key)
      try {
        const budget = CARNIVAL_MODEL_BUDGETS[model.key]
        const initialCost = summarizeSceneCost(instance.group)
        expect(initialCost.drawCalls).toBeLessThanOrEqual(budget.drawCalls)
        expect(initialCost.triangles).toBeLessThanOrEqual(budget.triangles)
        expect(initialCost.geometries).toBeLessThanOrEqual(budget.geometries)
        expect(initialCost.materials).toBeLessThanOrEqual(budget.materials)
        for (const time of [0, 0.5, 1.8, 3, 10]) {
          instance.update?.(time, time === 0 ? 1 : 0, true)
          const bounds = new THREE.Box3().setFromObject(instance.group)
          const size = bounds.getSize(new THREE.Vector3())
          expect(bounds.min.y).toBeGreaterThanOrEqual(-EPSILON)
          expect(size.y).toBeGreaterThanOrEqual(budget.height[0])
          expect(size.y).toBeLessThanOrEqual(budget.height[1])
          if (model.footprint) {
            expect(size.x).toBeLessThanOrEqual(model.footprint[0] * 2 + EPSILON)
            expect(size.z).toBeLessThanOrEqual(model.footprint[1] * 2 + EPSILON)
            expect(size.x).toBeGreaterThan(model.footprint[0] * 2 * 0.6)
            // The thin entrance arch intentionally leaves most of its depth clear.
            expect(size.z).toBeGreaterThan(
              model.footprint[1] * 2 * (model.key === 'entrance-gate' ? 0.35 : 0.5),
            )
          } else {
            expect(size.x).toBeGreaterThan(3.3)
            expect(size.x).toBeLessThanOrEqual(3.8)
            expect(size.z).toBeGreaterThan(7.4)
            expect(size.z).toBeLessThanOrEqual(8.1)
          }
          expect(summarizeSceneCost(instance.group)).toEqual(initialCost)
        }
        instance.group.traverse((object) => {
          expect(object instanceof THREE.Light).toBe(false)
          if (
            model.key === 'star-moon-float' ||
            object instanceof THREE.InstancedMesh ||
            object.name === 'carnival-flag'
          )
            expect(object.castShadow).toBe(false)
        })
        if (model.key === 'parade-lane') {
          const bounds = new THREE.Box3().setFromObject(instance.group)
          expect(bounds.min.y).toBeCloseTo(0.01, 6)
          expect(bounds.max.y).toBeCloseTo(0.115, 6)
        }
      } finally {
        instance.dispose()
      }
    })

    it(`${model.key}: releases live resources exactly once and isolates instances`, () => {
      const first = buildCarnivalModel(model.key)
      const second = buildCarnivalModel(model.key)
      const resources = new Set<THREE.BufferGeometry | THREE.Material | THREE.InstancedMesh>()
      first.group.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        resources.add(object.geometry)
        for (const material of Array.isArray(object.material) ? object.material : [object.material])
          resources.add(material)
        if (object instanceof THREE.InstancedMesh) resources.add(object)
      })
      const disposals = new Map([...resources].map((resource) => [resource, 0]))
      for (const resource of resources) {
        const onDispose = () => {
          disposals.set(resource, disposals.get(resource)! + 1)
        }
        if (resource instanceof THREE.InstancedMesh) resource.addEventListener('dispose', onDispose)
        else if (resource instanceof THREE.Material) resource.addEventListener('dispose', onDispose)
        else resource.addEventListener('dispose', onDispose)
      }
      first.dispose()
      first.dispose()
      for (const count of disposals.values()) expect(count).toBe(1)
      second.group.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        expect(resources.has(object.geometry)).toBe(false)
        for (const material of Array.isArray(object.material) ? object.material : [object.material])
          expect(resources.has(material)).toBe(false)
      })
      second.update?.(2, 0, true)
      second.dispose()
    })
  }

  it('running switch freezes preview poses and resumes without jumping', () => {
    const instance = buildCarnivalModel('game-street')
    try {
      const ball = instance.group.getObjectByName('carnival-thrown-ball')!
      instance.update?.(0, 1, true)
      instance.update?.(0.5, 1, true)
      const pose = ball.position.clone()
      instance.update?.(1, 0, false)
      instance.update?.(20, 0, false)
      expect(ball.position.equals(pose)).toBe(true)
      instance.update?.(20, 1, true)
      expect(ball.position.equals(pose)).toBe(true)
      instance.update?.(20.1, 1, true)
      expect(ball.position.equals(pose)).toBe(false)
    } finally {
      instance.dispose()
    }
  })
})
