import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import {
  buildCloudShadows,
  buildSoftMist,
  cloudShadowPresence,
  mistPresence,
  readWorldAmbient,
  scatterMistPuffs,
} from './softMist'

const at = (hour: number, extra: Partial<Parameters<typeof mistPresence>[0]> = {}) =>
  mistPresence({ dayFraction: hour / 24, daylight: 1, fog: 0, rain: 0, ...extra })

describe('shared soft mist', () => {
  it('peaks in the morning, is gone by noon and at night, keeps a dusk wisp', () => {
    expect(at(7)).toBeGreaterThan(0.95)
    expect(at(12)).toBe(0)
    expect(at(0)).toBe(0)
    expect(at(18)).toBeGreaterThan(0.1)
    expect(at(18)).toBeLessThan(0.35)
    expect(at(12, { fog: 1 })).toBeCloseTo(0.9, 5)
    expect(at(12, { rain: 1 })).toBeCloseTo(0.5, 5)
  })

  it('reads a missing ambient as a fogless noon', () => {
    const ambient = readWorldAmbient(new THREE.Group())
    expect(mistPresence(ambient)).toBe(0)
    expect(cloudShadowPresence(ambient)).toBe(1)
  })

  it('shows cloud shadows only in sunlight and clear weather', () => {
    const shadow = (extra: Partial<Parameters<typeof cloudShadowPresence>[0]>) =>
      cloudShadowPresence({ dayFraction: 0.5, daylight: 1, fog: 0, rain: 0, ...extra })
    expect(shadow({})).toBe(1)
    expect(shadow({ daylight: 0.1 })).toBe(0)
    expect(shadow({ rain: 1 })).toBe(0)
    expect(shadow({ fog: 0.5 })).toBeCloseTo(0.5, 5)
  })

  it('scatters deterministically, only where the surface accepts, and keeps spacing', () => {
    const options = {
      area: { x: 0, z: 0, halfX: 40, halfZ: 40 },
      count: 12,
      spacing: 7,
      surfaceAt: (x: number) => (x > 0 ? 3 : undefined),
    }
    const puffs = scatterMistPuffs(options)
    expect(scatterMistPuffs(options)).toEqual(puffs)
    expect(puffs.length).toBeGreaterThan(6)
    for (const p of puffs) {
      expect(p.x).toBeGreaterThan(0)
      expect(p.y).toBeGreaterThan(3)
    }
    for (let i = 0; i < puffs.length; i++)
      for (let j = i + 1; j < puffs.length; j++)
        expect(
          Math.hypot(puffs[i]!.x - puffs[j]!.x, puffs[i]!.z - puffs[j]!.z),
        ).toBeGreaterThanOrEqual(7)
  })

  it('builds one hidden instanced batch that follows the ambient and disposes cleanly', () => {
    const root = new THREE.Group()
    const puffs = scatterMistPuffs({
      area: { x: 0, z: 0, halfX: 30, halfZ: 30 },
      count: 6,
      surfaceAt: () => 0,
    })
    const mist = buildSoftMist(root, { name: 'test', puffs, maxOpacity: 0.4 })
    expect(mist.mesh.count).toBe(puffs.length)
    mist.update(0)
    expect(mist.mesh.visible).toBe(false)
    root.userData.worldAmbient = { dayFraction: 7 / 24, daylight: 1, fog: 0, rain: 0 }
    mist.update(1)
    expect(mist.mesh.visible).toBe(true)
    expect((mist.mesh.material as THREE.MeshBasicMaterial).opacity).toBeGreaterThan(0.35)
    mist.dispose()
    expect(root.children).toHaveLength(0)
  })

  it('drifts cloud shadows with the wind and wraps them inside the area', () => {
    const root = new THREE.Group()
    const area = { minX: 0, maxX: 100, minZ: 0, maxZ: 100 }
    const shadows = [{ x: 90, z: 50, length: 40, width: 20, seed: 1 }]
    const clouds = buildCloudShadows(root, {
      name: 'shadows',
      area,
      y: 1,
      shadows,
      wind: [1, 0],
      speed: 1,
      maxOpacity: 0.2,
    })
    clouds.update(0)
    const read = () => {
      const m = new THREE.Matrix4()
      clouds.mesh.getMatrixAt(0, m)
      return new THREE.Vector3().setFromMatrixPosition(m)
    }
    const start = read()
    expect(start.x).toBeCloseTo(90, 5)
    clouds.update(30)
    const later = read()
    expect(later.x).toBeCloseTo(20, 5)
    expect(later.x).toBeGreaterThanOrEqual(area.minX)
    expect(later.z).toBeCloseTo(50, 5)
    clouds.dispose()
  })
})
