export type FacilityFaultStatus = 'broken' | 'repairing'

export interface FacilityFault {
  facilityId: string
  status: FacilityFaultStatus
  repairDurationSeconds: number
  repairRemainingSeconds: number
  brokenAtSeconds: number
}

export interface FacilityMaintenanceState {
  elapsedSeconds: number
  faults: FacilityFault[]
}

export interface FacilityMaintenancePort {
  setFacilityBroken: (facilityId: string) => boolean
  setFacilityRepairing: (facilityId: string) => boolean
  setFacilityRepaired: (facilityId: string) => boolean
}

export class FacilityMaintenanceSystem {
  private elapsedSeconds = 0
  private readonly faults = new Map<string, FacilityFault>()

  constructor(private readonly port: FacilityMaintenancePort) {}

  breakFacility(facilityId: string, repairDurationSeconds: number): boolean {
    validateDuration(repairDurationSeconds)
    if (!facilityId.trim() || this.faults.has(facilityId)) return false
    if (!this.port.setFacilityBroken(facilityId)) return false
    this.faults.set(facilityId, {
      facilityId,
      status: 'broken',
      repairDurationSeconds,
      repairRemainingSeconds: repairDurationSeconds,
      brokenAtSeconds: this.elapsedSeconds,
    })
    return true
  }

  startRepair(facilityId: string): boolean {
    const fault = this.faults.get(facilityId)
    if (!fault || fault.status === 'repairing') return false
    if (!this.port.setFacilityRepairing(facilityId)) return false
    fault.status = 'repairing'
    return true
  }

  update(deltaSeconds: number): void {
    validateDuration(deltaSeconds)
    this.elapsedSeconds += deltaSeconds
    if (deltaSeconds === 0) return
    for (const fault of [...this.faults.values()]) {
      if (fault.status !== 'repairing') continue
      fault.repairRemainingSeconds = Math.max(0, fault.repairRemainingSeconds - deltaSeconds)
      if (fault.repairRemainingSeconds === 0 && this.port.setFacilityRepaired(fault.facilityId)) {
        this.faults.delete(fault.facilityId)
      }
    }
  }

  getFault(facilityId: string): FacilityFault | undefined {
    const fault = this.faults.get(facilityId)
    return fault ? { ...fault } : undefined
  }

  getSnapshot(): FacilityMaintenanceState {
    return {
      elapsedSeconds: this.elapsedSeconds,
      faults: [...this.faults.values()].map((x) => ({ ...x })),
    }
  }

  restore(state: FacilityMaintenanceState): void {
    validateDuration(state.elapsedSeconds)
    this.faults.clear()
    for (const fault of state.faults) {
      validateDuration(fault.repairDurationSeconds)
      validateDuration(fault.repairRemainingSeconds)
      validateDuration(fault.brokenAtSeconds)
      if (!fault.facilityId.trim() || this.faults.has(fault.facilityId)) {
        throw new Error('维修存档包含无效或重复设施')
      }
      this.faults.set(fault.facilityId, { ...fault })
    }
    this.elapsedSeconds = state.elapsedSeconds
  }
}

function validateDuration(value: number): void {
  if (!Number.isFinite(value) || value < 0) throw new RangeError('时间必须是非负有限数')
}
