import { expect, it } from 'vitest'
import * as THREE from 'three'
import { buildCarnivalModel, CARNIVAL_MODELS, carnivalDefaultLayout } from './carnivalModels'
import { resolveCarnivalModelLayout } from './carnivalModelLayout'
import { CARNIVAL_MODEL_BUDGETS } from './carnivalModelBudgets'
import { summarizeSceneCost } from '../../rendering/sceneCost'

for (const model of CARNIVAL_MODELS) {
  it(`${model.key}: footprint-driven geometry retains height and submission cost`, () => {
    const original = buildCarnivalModel(model.key)
    const nominal = carnivalDefaultLayout(model.key)
    const initial = new THREE.Box3().setFromObject(original.group).getSize(new THREE.Vector3())
    try {
      for (const [sx, sz] of [
        [0.8, 1.2],
        [1, 0.8],
      ] as const) {
        const instance = buildCarnivalModel(model.key, {
          worldWidth: nominal.worldWidth * sx,
          worldDepth: nominal.worldDepth * sz,
        })
        try {
          const bounds = new THREE.Box3().setFromObject(instance.group)
          const size = bounds.getSize(new THREE.Vector3())
          expect(size.x).toBeCloseTo(initial.x * sx, 5)
          expect(size.z).toBeCloseTo(initial.z * sz, 5)
          expect(size.y).toBeCloseTo(initial.y, 5)
          expect(bounds.min.y).toBeGreaterThanOrEqual(-1e-6)
          expect(summarizeSceneCost(instance.group).drawCalls).toBeLessThanOrEqual(
            CARNIVAL_MODEL_BUDGETS[model.key].drawCalls,
          )
        } finally {
          instance.dispose()
        }
      }
    } finally {
      original.dispose()
    }
  })
}

it('edge/corner frontage and placement rotations preserve bounds throughout animation', () => {
  for (const entrance of [
    { x: 4, z: 0 },
    { x: -4, z: 0 },
    { x: 0, z: 3 },
    { x: 0, z: -3 },
    { x: 4, z: 3 },
  ]) {
    const input = { worldWidth: 6, worldDepth: 4, entranceLocal: entrance }
    const frame = resolveCarnivalModelLayout(6, 4, input)
    const instance = buildCarnivalModel('game-street', input)
    try {
      for (let turn = 0; turn < 4; turn++) {
        instance.group.rotation.y = (turn * Math.PI) / 2
        for (const time of [0, 0.5, 1.8]) {
          instance.update?.(time, 1, true)
          const bounds = new THREE.Box3().setFromObject(instance.group)
          const size = bounds.getSize(new THREE.Vector3())
          expect(size.x).toBeLessThanOrEqual((turn % 2 ? 4 : 6) + 1e-6)
          expect(size.z).toBeLessThanOrEqual((turn % 2 ? 6 : 4) + 1e-6)
          expect(size.y).toBeGreaterThan(2.5)
          const facing = instance.frontAnchor.getWorldPosition(new THREE.Vector3()).normalize()
          const expected = frame.front
            .clone()
            .applyAxisAngle(new THREE.Vector3(0, 1, 0), (turn * Math.PI) / 2)
          expect(facing.dot(expected)).toBeCloseTo(1, 6)
        }
      }
    } finally {
      instance.dispose()
    }
  }
})
it('invalid layout is rejected before allocating resources', () => {
  for (const width of [0, -1, NaN, Infinity])
    expect(() => buildCarnivalModel('ticket-kiosk', { worldWidth: width, worldDepth: 4 })).toThrow()
  expect(() =>
    buildCarnivalModel('ticket-kiosk', {
      worldWidth: 4,
      worldDepth: 4,
      entranceLocal: { x: 0, z: 0 },
    }),
  ).toThrow()
  const float = buildCarnivalModel('star-moon-float', { worldWidth: 3.6, worldDepth: 8 })
  expect(
    new THREE.Box3().setFromObject(float.group).getSize(new THREE.Vector3()).x,
  ).toBeGreaterThan(2)
  float.dispose()
})
