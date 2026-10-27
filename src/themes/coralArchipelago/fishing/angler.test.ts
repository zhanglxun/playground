import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { LowPolyModelContext } from '../../shared/lowPolyModelContext'
import { ANGLER_POSES, anglerPose, createAngler } from './angler'
import { anglerCue } from './fishingVisuals'
import { FISH_SPECIES } from './fishingRules'

describe('船上的钓鱼人', () => {
  it('winds the rod back over the shoulder in step with the power bar', () => {
    expect(anglerPose({ kind: 'windup', power: 0 }).rod).toBeCloseTo(ANGLER_POSES.ready.rod)
    expect(anglerPose({ kind: 'windup', power: 1 }).rod).toBeCloseTo(ANGLER_POSES.windup.rod)
    const half = anglerPose({ kind: 'windup', power: 0.5 }).rod
    expect(half).toBeLessThan(ANGLER_POSES.ready.rod)
    expect(half).toBeGreaterThan(ANGLER_POSES.windup.rod)
  })

  it('leans back and twists the other way only while countering a run', () => {
    const fighting = anglerPose({ kind: 'run', run: -1, countering: true })
    const dragged = anglerPose({ kind: 'run', run: -1, countering: false })
    expect(fighting.lean).toBeLessThan(0)
    expect(dragged.lean).toBeGreaterThan(0)
    expect(Math.sign(fighting.twist)).toBe(-Math.sign(dragged.twist))
  })

  it('maps each fishing moment to an action: swing, bite, fight, show off the catch', () => {
    expect(anglerCue(null, 9, 9).kind).toBe('rest')
    const waiting = { phase: 'waiting', perfect: false, nibble: false, biting: true } as const
    expect(anglerCue(waiting, 0.1, 9).kind).toBe('cast')
    expect(anglerCue(waiting, 2, 9).kind).toBe('bite')
    const reeling = {
      phase: 'reeling',
      progress: 0.3,
      tension: 0.2,
      struggling: true,
      run: 1,
      countering: true,
      strike: 'normal',
    } as const
    expect(anglerCue(reeling, 9, 9)).toEqual({ kind: 'run', run: 1, countering: true })
    const caught = { phase: 'result', outcome: 'caught', catch: null } as const
    expect(anglerCue(caught, 9, 1).kind).toBe('hold')
    expect(anglerCue(caught, 9, 10).kind).toBe('ready')
    expect(anglerCue({ phase: 'result', outcome: 'snapped', catch: null }, 9, 9).kind).toBe('slump')
  })

  it('costs four draws, stows the rod while sailing and raises the fish above the hat', () => {
    const ctx = new LowPolyModelContext(() => 0)
    const boat = new THREE.Group()
    const angler = createAngler(ctx, boat)
    const meshes: THREE.Mesh[] = []
    angler.root.traverse((o) => {
      if (o instanceof THREE.Mesh) meshes.push(o)
    })
    // 腿、上身、双臂、钓竿各一张合并网格；鱼另算（平时不显示）。
    const rigid = meshes.filter((m) => m.geometry.getAttribute('color'))
    expect(rigid).toHaveLength(4)
    for (let i = 0; i < 60; i++) angler.update(i / 60, 1 / 60, { kind: 'rest' }, 0)
    const visible = (o: THREE.Object3D) => {
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false
      return true
    }
    expect(rigid.filter(visible)).toHaveLength(3)

    for (let i = 0; i < 120; i++)
      angler.update(i / 60, 1 / 60, { kind: 'hold' }, 0, FISH_SPECIES[0]!.look)
    boat.updateMatrixWorld(true)
    // 举的是蝠鲼：三种形状的鱼里只显示魟那一个。
    const shown = meshes.filter((m) => !m.geometry.getAttribute('color') && visible(m))
    expect(shown).toHaveLength(1)
    const fish = shown[0]!
    expect(fish.getWorldPosition(new THREE.Vector3()).y).toBeGreaterThan(1)
    ctx.dispose()
  })
})
