import { BASTION_TOP, fortCorners, fortLiftToWorld, fortToWorld } from '../cliffFortressFort'
import type { PadDef } from './defenseData'
import { HQ_POSITION, ROAD_CLEARANCE, marchRoadDistance } from './defenseMarch'
import { CLIFF_GRID, terrainAt } from '../cliffFortressTerrain'
import { HARBOR } from '../cliffFortressBay'
import { GROUND_Y } from '../cliffFortressLand'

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

/**
 * 码头位：湾头东角的石砌码头台（`cliffFortressBay.ts` 的 `HARBOR`）正中。2026-11-10 用户决定从
 * 主岛西北岸挪过来——全图只有湾头这一段岸线既贴着海面、又放得下码头，其余都是十几米高的崖；
 * 原先的西北岸码头位在崖顶上，栈桥悬在离水 12 的半空里。
 *
 * 码头位坐在台面上：`lift` 让台面高（`GROUND_Y + lift`）正好等于台顶 `PIER_TOP_Y`。代价是它离
 * 海湾沙滩登陆口的泊位只有 ~10：敌船靠岸洗劫时码头在射程内（见设计稿 §5 的位置变更记录）。
 * `defensePads.test.ts` 校验：台面高度契约、朝向与海图下水点一致、离可建格与炮位的间距、水路通母船环线。
 */
export const DOCK_PADS: readonly PadDef[] = [
  {
    id: 'dock-1',
    zone: 'dock',
    site: 'dock',
    label: '海湾码头',
    x: HARBOR.x,
    z: HARBOR.z,
    lift: HARBOR.top - GROUND_Y,
  },
]

/** 固定位：要塞六个角楼顶 + 码头位。其余全部是「地面位」（见下面的 `groundPadAt`）。 */
export const PADS: readonly PadDef[] = [...FORT_PADS, ...DOCK_PADS]

// ---------------------------------------------------------------------------------------------
// 地面位：全图可建格上的任意一格（与乐园一样全地图可建），按需即时生成，不是写死的清单。
// ---------------------------------------------------------------------------------------------

/** 两座地面工事中心的最小间距（2×2 格的炮座，隔一格才放得下）。 */
export const GROUND_SPACING = 4

const GROUND_ID = /^g(\d+)_(\d+)$/
export const isGroundPadId = (id: string): boolean => GROUND_ID.test(id)

/** 一格是不是能建：地形分类 `buildable`，且不压在登陆兵的行军路上。 */
function cellBuildable(x: number, z: number): boolean {
  return terrainAt(x, z) === 'buildable' && marchRoadDistance(x, z) > ROAD_CLEARANCE
}

function groundPad(ix: number, iz: number): PadDef | null {
  const { width, height, cellSize, originWorldX, originWorldZ } = CLIFF_GRID
  if (ix < 0 || iz < 0 || ix >= width || iz >= height) return null
  const x = originWorldX + (ix + 0.5) * cellSize
  const z = originWorldZ + (iz + 0.5) * cellSize
  if (!cellBuildable(x, z)) return null
  return { id: `g${ix}_${iz}`, zone: 'inland', site: 'ground', label: '空地', x, z }
}

/** 按 id 取地面位；id 不是地面位、或那一格不能建则 null。 */
export function groundPadById(id: string): PadDef | null {
  const m = GROUND_ID.exec(id)
  return m ? groundPad(Number(m[1]), Number(m[2])) : null
}

/** 世界坐标所在的那一格（吸附到格心）；不能建则 null。 */
export function groundPadAt(x: number, z: number): PadDef | null {
  const { cellSize, originWorldX, originWorldZ } = CLIFF_GRID
  return groundPad(
    Math.floor((x - originWorldX) / cellSize),
    Math.floor((z - originWorldZ) / cellSize),
  )
}

let cells: readonly PadDef[] | null = null
/** 全图所有可建格（缓存；渲染可建区域覆盖层、机器人选址、测试用）。 */
export function buildableCells(): readonly PadDef[] {
  if (cells) return cells
  const out: PadDef[] = []
  for (let iz = 0; iz < CLIFF_GRID.height; iz++)
    for (let ix = 0; ix < CLIFF_GRID.width; ix++) {
      const pad = groundPad(ix, iz)
      if (pad) out.push(pad)
    }
  return (cells = out)
}

/** 总部（要塞中央的指挥台）的世界坐标：来自海防布局（编辑器里可调），默认就是要塞中心。 */
export const CORE_POSITION: readonly [number, number] = HQ_POSITION
