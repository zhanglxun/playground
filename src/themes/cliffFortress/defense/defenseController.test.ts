import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createDefenseController } from './defenseController'
import { PADS } from './defensePads'
import { seaPads } from './defenseSeaPads'
import { OBSTACLES } from './defenseData'
import { seaMap } from './map/seaMap'

describe('海防控制器', () => {
  it('点中炮位附近选中它，点远处取消；建造/重建/重开走同一套指令', () => {
    const c = createDefenseController()
    const pad = PADS[0]!
    // 从正上方往下看：命中炮位自己台面高度处的那一点。
    const down = (x: number, z: number) =>
      new THREE.Ray(new THREE.Vector3(x, 200, z), new THREE.Vector3(0, -1, 0))
    expect(c.pickPad(down(pad.x + 1, pad.z - 1))).toBe(pad.id)
    expect(c.pickPad(down(pad.x + 40, pad.z))).toBeNull()
    // 斜着看角楼顶：射线穿过炮位台面中心必须选中它，而不是选中它背后的地面。
    const fort = PADS.find((p) => p.zone === 'fort')!
    const target = new THREE.Vector3(fort.x, 12 + (fort.lift ?? 0) + 1, fort.z)
    const origin = target.clone().add(new THREE.Vector3(60, 80, 60))
    expect(c.pickPad(new THREE.Ray(origin, target.clone().sub(origin).normalize()))).toBe(fort.id)
    c.select(pad.id)
    expect(c.getView().selected).toMatchObject({ padId: pad.id, status: 'empty' })
    // 没在建造栏选工事时，点空炮位只是选中；选了工事再点，直接落地。
    c.command({ type: 'arm', chain: 'shot' })
    expect(c.getView().armed).toBe('shot')
    c.select(pad.id)
    expect(c.getView().selected?.status).toBe('ok')
    expect(c.getView().coins).toBeLessThan(300)
    c.command({ type: 'sell' })
    expect(c.getView().selected?.status).toBe('empty')
    c.command({ type: 'restart' })
    expect(c.getView()).toMatchObject({ act: 1, commander: 'prep', selected: null })
    c.dispose()
  })

  it('海障链走界面也建得出来：选海障链 → 点海面上的海位 → 直接建暗桩（1.18.3 R3 试玩反馈）', () => {
    const c = createDefenseController()
    c.command({ type: 'arm', chain: 'obstacle' })
    expect(c.getView().armed).toBe('obstacle')
    expect(c.getView().armedName).toBe(OBSTACLES.stakes.name)
    expect(c.getView().armedCost).toBe(OBSTACLES.stakes.cost)
    const pad = seaPads(seaMap())[0]!
    const id = c.pickPad(new THREE.Ray(new THREE.Vector3(pad.x + 1, 200, pad.z), new THREE.Vector3(0, -1, 0)))
    expect(id).toBe(pad.id)
    const coins = c.getView().coins
    c.select(id)
    expect(c.getView().selected).toMatchObject({ padId: pad.id, status: 'ok', kindName: OBSTACLES.stakes.name })
    expect(c.getView().coins).toBe(coins - OBSTACLES.stakes.cost)
    c.dispose()
  })

  it('步进与逐帧渲染不抛错，视图只在变化时发布', () => {
    const c = createDefenseController()
    const seen: number[] = []
    const off = c.subscribe((v) => seen.push(v.coins))
    // 开局是整备期：母船待命，不能迎战，点「启航」才开始巡航。
    expect(c.getView()).toMatchObject({ prep: true, canStart: true, canHurry: false })
    expect(c.getView().status).toMatch(/整备中/)
    c.command({ type: 'startAct' })
    expect(c.getView().status).toMatch(/母船巡航中/)
    expect(c.getView().canHurry).toBe(true)
    c.command({ type: 'hurry' })
    for (let i = 0; i < 20 * 400 && c.getView().commander !== 'assault'; i++) {
      c.step(0.05)
      c.frame(1 / 60)
    }
    expect(c.getView().commander).toBe('assault')
    expect(c.getView().status).toMatch(/来袭/)
    expect(c.getView().enemiesLeft).toBeGreaterThan(0)
    expect(seen.length).toBeGreaterThan(0)
    off()
    c.dispose()
  })
})
