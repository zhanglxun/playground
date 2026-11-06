import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { LowPolyModelContext } from '../../shared/lowPolyModelContext'
import { ANGLER_POSES, ANGLER_TIMELINES, anglerPose, anglerPoseAt, createAngler } from './angler'
import { anglerCue, hugsCatch } from './fishingVisuals'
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

  it('pulls differently for each fish character, and plain fish keep the old pose', () => {
    const plain = anglerPose({ kind: 'run', run: 1, countering: false })
    expect(anglerPose({ kind: 'run', run: 1, countering: false, behavior: 'default' })).toEqual(plain)
    const heavy = anglerPose({ kind: 'run', run: 1, countering: false, behavior: 'heavy' })
    const glider = anglerPose({ kind: 'run', run: 1, countering: false, behavior: 'glider' })
    const darter = anglerPose({ kind: 'run', run: 1, countering: false, behavior: 'darter' })
    expect(heavy.lean).toBeGreaterThan(glider.lean)
    expect(glider.lean).toBeGreaterThan(plain.lean)
    expect(darter.shake).toBeGreaterThan(plain.shake)
    // 顶住时后仰得更深，而不是被拽得更前。
    const braced = anglerPose({ kind: 'run', run: 1, countering: true, behavior: 'heavy' })
    expect(braced.lean).toBeLessThan(anglerPose({ kind: 'run', run: 1, countering: true }).lean)
    // 章鱼扒住：钉在原地，竿梢不乱抖。
    expect(anglerPose({ kind: 'clamp' }).shake).toBeLessThan(plain.shake)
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
    expect(anglerCue(caught, 9, 0.3).kind).toBe('heave')
    expect(anglerCue(caught, 9, 1).kind).toBe('hold')
    expect(anglerCue(caught, 9, 10).kind).toBe('ready')
    expect(anglerCue({ phase: 'result', outcome: 'snapped', catch: null }, 9, 9).kind).toBe('slump')
  })

  it('lifts small catches overhead and hugs big ones to the chest', () => {
    const species = (id: string) => FISH_SPECIES.find((s) => s.id === id)!
    const catchOf = (id: string, sizeCm: number) => ({
      speciesId: id,
      name: id,
      rarity: 'common' as const,
      sizeCm,
      color: '#fff',
      look: species(id).look,
    })
    const caught = (fish: ReturnType<typeof catchOf>) =>
      anglerCue({ phase: 'result', outcome: 'caught', catch: fish }, 9, 1).kind
    expect(caught(catchOf('clownfish', 8))).toBe('hold')
    expect(caught(catchOf('tuna', 120))).toBe('hug')
    // 翻车鱼竖着比人高，多小都抱；魟是扁的，多大都举。
    expect(hugsCatch(catchOf('ocean-sunfish', 90))).toBe(true)
    expect(hugsCatch(catchOf('manta-ray', 400))).toBe(false)
  })

  it('keeps the held fish clear of the hat overhead and below the eyes in a hug', () => {
    const measure = (id: string, sizeCm: number) => {
      const look = FISH_SPECIES.find((s) => s.id === id)!.look
      const kind = hugsCatch({ sizeCm, look }) ? 'hug' : 'hold'
      const ctx = new LowPolyModelContext(() => 0)
      const boat = new THREE.Group()
      const angler = createAngler(ctx, boat)
      let overHat = Infinity,
        overChin = -Infinity
      for (let i = 0; i < 270; i++) {
        angler.update(
          i / 60,
          1 / 60,
          { kind },
          0,
          look,
          THREE.MathUtils.clamp(0.85 + sizeCm / 250, 0.9, 1.3),
        )
        if (i < 60) continue // 头一秒是从胸前往上举的过程
        boat.updateMatrixWorld(true)
        const torso = angler.root.children[1]!
        const at = (y: number) => new THREE.Vector3(0, y, 0).applyMatrix4(torso.matrixWorld).y
        const box = new THREE.Box3()
        angler.root.traverse((o) => {
          if (o.name.startsWith('Held catch') && o.visible && o instanceof THREE.Mesh)
            box.expandByObject(o)
        })
        overHat = Math.min(overHat, box.min.y - at(0.71))
        overChin = Math.max(overChin, box.max.y - at(0.4))
      }
      ctx.dispose()
      return { kind, overHat, overChin }
    }
    for (const [id, size] of [
      ['clownfish', 8],
      ['moorish-idol', 22],
      ['salmon', 45],
      ['manta-ray', 400],
    ] as const) {
      const held = measure(id, size)
      expect(held.kind).toBe('hold')
      // 举过头：整条鱼（含鳍）都在帽顶之上，不吞掉帽子。
      expect(held.overHat).toBeGreaterThan(0)
    }
    for (const [id, size] of [
      ['tuna', 150],
      ['mahi-mahi', 100],
    ] as const) {
      const held = measure(id, size)
      expect(held.kind).toBe('hug')
      // 抱在胸前：鱼背最多挡到嘴，不把整张脸和帽子遮掉。
      expect(held.overChin).toBeLessThan(0.36)
    }
  })

  it('costs four draws at a time (rod and grapple take turns), stows the rod while sailing and raises the fish above the hat', () => {
    const ctx = new LowPolyModelContext(() => 0)
    const boat = new THREE.Group()
    const angler = createAngler(ctx, boat)
    const meshes: THREE.Mesh[] = []
    angler.root.traverse((o) => {
      if (o instanceof THREE.Mesh) meshes.push(o)
    })
    // 腿、上身、双臂、钓竿、抓钩（带钩 / 只剩绳盘两块，和钓竿三选一）各一张合并网格；鱼另算。
    // （手里的怪东西——漂流瓶、旧靴子、小宝箱——也是顶点色网格，属于「鱼」那一份。）
    const rigid = meshes.filter(
      (m) => m.geometry.getAttribute('color') && !m.name.startsWith('Held catch'),
    )
    expect(rigid).toHaveLength(7)
    for (let i = 0; i < 60; i++) angler.update(i / 60, 1 / 60, { kind: 'rest' }, 0)
    const visible = (o: THREE.Object3D) => {
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false
      return true
    }
    expect(rigid.filter(visible)).toHaveLength(4)

    for (let i = 0; i < 120; i++)
      angler.update(i / 60, 1 / 60, { kind: 'hold' }, 0, FISH_SPECIES[0]!.look)
    boat.updateMatrixWorld(true)
    // 举的是蝠鲼：三种形状的鱼里只显示魟那一个。
    const shown = meshes.filter((m) => m.name.startsWith('Held catch') && visible(m))
    expect(shown).toHaveLength(1)
    const fish = shown[0]!
    expect(fish.getWorldPosition(new THREE.Vector3()).y).toBeGreaterThan(1)
    // 举着的鱼往下滴水：细小水珠，最多十几颗，一次绘制。
    const drips = angler.root.getObjectByName('Catch drips') as THREE.InstancedMesh
    expect(drips.visible).toBe(true)
    expect(drips.count).toBeGreaterThan(0)
    ctx.dispose()
  })

  it('heaves the fish out, then lifts it with a hop, sways side to side and settles', () => {
    const heaveEnd = anglerPoseAt({ kind: 'heave' }, 0.7)
    const holdStart = anglerPoseAt({ kind: 'hold' }, 0)
    // 两段时间线接得上：鱼落进手里那一帧姿势不跳。
    expect(Math.abs(heaveEnd.lean - holdStart.lean)).toBeLessThan(0.05)
    expect(Math.abs(heaveEnd.arms - holdStart.arms)).toBeLessThan(0.05)
    // 先猛地后仰把竿扛起来。
    expect(anglerPoseAt({ kind: 'heave' }, 0.2).rod).toBeLessThan(-0.4)
    // 举过头顶时颠起来、帽子被颠离头顶。
    const lifted = anglerPoseAt({ kind: 'hold' }, 0.75)
    expect(lifted.arms).toBeLessThan(-1.1)
    expect(lifted.hop).toBeGreaterThan(0.02)
    expect(lifted.hat).toBeGreaterThan(0.8)
    // 左右展示：半个周期两侧扭向相反，头反向歪。
    const period = ANGLER_TIMELINES.hold!.swing.period
    const a = anglerPoseAt({ kind: 'hold' }, period * 1.25)
    const b = anglerPoseAt({ kind: 'hold' }, period * 1.75)
    expect(Math.sign(a.twist)).toBe(-Math.sign(b.twist))
    expect(Math.abs(a.twist)).toBeGreaterThan(0.15)
    expect(a.joy).toBeCloseTo(1)
    // 结尾收住：不再摆，鱼放低到脸前。
    const settled = anglerPoseAt({ kind: 'hold' }, 4.5)
    expect(settled.twist).toBeCloseTo(0)
    expect(settled.arms).toBeGreaterThan(lifted.arms)
    // 拍点之间平滑：相邻 1/60 秒的变化都很小（没有跳变）。
    for (let u = 0; u < 4.5; u += 1 / 60) {
      const p = anglerPoseAt({ kind: 'hold' }, u),
        q = anglerPoseAt({ kind: 'hold' }, u + 1 / 60)
      expect(Math.abs(q.arms - p.arms)).toBeLessThan(0.08)
      expect(Math.abs(q.lean - p.lean)).toBeLessThan(0.03)
    }
  })

  it('bakes face, hat and ribbon motion into the torso mesh as morph targets', () => {
    const ctx = new LowPolyModelContext(() => 0)
    const angler = createAngler(ctx, new THREE.Group())
    const meshes: THREE.Mesh[] = []
    angler.root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry.getAttribute('color')) meshes.push(o)
    })
    const torso = meshes.find((m) => m.morphTargetInfluences?.length)!
    expect(torso.morphTargetInfluences).toHaveLength(5)
    // 形变存的是增量：必须按相对形变画，否则整张上身按 1 - Σ影响量缩放、举鱼时翻到底下。
    expect(torso.geometry.morphTargetsRelative).toBe(true)
    // 每个形变只动它该动的那几块：衬衫（第一块零件）从不跟着动，笑和眨眼只动五官。
    const total = torso.geometry.getAttribute('position').count
    const moved = (i: number, from = 0, to = total) => {
      const delta = torso.geometry.morphAttributes.position![i]!.array
      let count = 0
      for (let j = from; j < to; j++)
        if (Math.hypot(delta[j * 3]!, delta[j * 3 + 1]!, delta[j * 3 + 2]!) > 1e-5) count++
      return count
    }
    for (let i = 0; i < 5; i++) {
      expect(moved(i)).toBeGreaterThan(0)
      expect(moved(i, 0, 36)).toBe(0)
    }
    expect(moved(0)).toBeLessThan(total * 0.15)
    expect(moved(1)).toBeLessThan(total * 0.05)
    // 预算：整个人（不含鱼）三角面数守在 3000 以内。
    const triangles = meshes.reduce(
      (sum, m) => sum + m.geometry.getAttribute('position').count / 3,
      0,
    )
    expect(triangles).toBeLessThan(3000)
    for (let i = 0; i < 240; i++)
      angler.update(i / 60, 1 / 60, i < 42 ? { kind: 'heave' } : { kind: 'hold' }, 0)
    // 举鱼时在笑。
    expect(torso.morphTargetInfluences![0]).toBeGreaterThan(0.8)
    ctx.dispose()
  })
})

describe('换道具：钓竿 ↔ 抓钩（规划 1.15.0 第二轮）', () => {
  it('shows exactly one tool at a time, so swapping never costs an extra draw', () => {
    const ctx = new LowPolyModelContext(() => 0)
    const boat = new THREE.Group()
    const angler = createAngler(ctx, boat)
    const visible = (o: THREE.Object3D) => {
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false
      return true
    }
    const count = () => {
      let n = 0
      angler.root.traverse((o) => {
        if (o instanceof THREE.Mesh && o.geometry.getAttribute('color') && !o.name.startsWith('Held catch') && visible(o)) n++
      })
      return n
    }
    for (const tool of ['rod', 'grapple', 'coil'] as const) {
      for (let i = 0; i < 10; i++) angler.update(i / 60, 1 / 60, { kind: 'ready' }, 0, undefined, undefined, tool)
      expect(count(), tool).toBe(5)
    }
    // 抓钩拿在手里时，绳子从双手出来（双手在船上方）。
    const hands = angler.hands(new THREE.Vector3())
    expect(hands.y).toBeGreaterThan(0.3)
    ctx.dispose()
  })
})
