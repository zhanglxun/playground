import { describe, expect, it, vi } from 'vitest'
import { FacilityMaintenanceSystem } from './FacilityMaintenance'

describe('FacilityMaintenanceSystem', () => {
  it('故障不重复触发，维修仅按传入的游戏时间推进', () => {
    const port = {
      setFacilityBroken: vi.fn(() => true),
      setFacilityRepairing: vi.fn(() => true),
      setFacilityRepaired: vi.fn(() => true),
    }
    const system = new FacilityMaintenanceSystem(port)

    expect(system.breakFacility('carousel-1', 10)).toBe(true)
    expect(system.breakFacility('carousel-1', 10)).toBe(false)
    expect(system.startRepair('carousel-1')).toBe(true)
    system.update(0)
    expect(system.getFault('carousel-1')?.repairRemainingSeconds).toBe(10)
    system.update(4)
    expect(system.getFault('carousel-1')?.repairRemainingSeconds).toBe(6)
    system.update(6)
    expect(system.getFault('carousel-1')).toBeUndefined()
    expect(port.setFacilityBroken).toHaveBeenCalledTimes(1)
    expect(port.setFacilityRepaired).toHaveBeenCalledWith('carousel-1')
  })

  it('状态可序列化并恢复', () => {
    const port = {
      setFacilityBroken: () => true,
      setFacilityRepairing: () => true,
      setFacilityRepaired: () => true,
    }
    const source = new FacilityMaintenanceSystem(port)
    source.breakFacility('ride-1', 20)
    source.startRepair('ride-1')
    source.update(5)

    const saved = JSON.parse(JSON.stringify(source.getSnapshot()))
    const restored = new FacilityMaintenanceSystem(port)
    restored.restore(saved)
    expect(restored.getSnapshot()).toEqual(source.getSnapshot())
  })
})
