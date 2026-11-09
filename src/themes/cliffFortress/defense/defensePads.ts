import { BASTION_TOP, fortCorners, fortLiftToWorld, fortToWorld } from '../cliffFortressFort'
import { SHORE_PADS, type PadDef } from './defenseData'

/** 角楼顶上的炮位整体缩放：炮座与贴花都要落在圆形角楼的垛口圈以内。 */
export const FORT_PAD_SCALE = 0.62

/**
 * 要塞六个角楼顶的炮位：由六边形要塞算出，要塞挪动或改形时它们跟着走。坐标经过
 * `fortToWorld` / `fortLiftToWorld`——与世界里要塞网格的变换链（几何转角 → 地标组摆位）
 * 是同一条，`defensePads.test.ts` 直接拿 `buildFort()` 的角楼顶面核对。
 */
export const FORT_PADS: readonly PadDef[] = fortCorners().map(([lx, lz], i) => {
  const [x, z] = fortToWorld(lx, lz)
  return {
    id: `fort-${i + 1}`,
    zone: 'fort',
    site: 'tower',
    label: `角楼 ${i + 1} 号`,
    x,
    z,
    lift: fortLiftToWorld(BASTION_TOP),
    scale: FORT_PAD_SCALE,
  }
})

/** 全部炮位。 */
export const PADS: readonly PadDef[] = [...SHORE_PADS, ...FORT_PADS]

/** 要塞核心（指挥台）的世界坐标。 */
export const CORE_POSITION: readonly [number, number] = fortToWorld(0, 0)
