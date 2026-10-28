import {
  GROUND_Y,
  findIsland,
  islandSurfaceHeight,
  type ArchipelagoLayout,
} from './archipelagoGeometry'
import { jettyFor } from './archipelagoJetties'

/**
 * 建造岛的入园大门：立在全长码头上岸的地方，门洞正对码头（2026-10-28 用户：「入口放在码头
 * 入口接壤的地方，更大气一点」）。原来的入口是离默认镜头最近的一格陆地，和码头没关系。
 *
 * 门的局部坐标（`rendering/visitors/archipelagoEntrance.ts`）：通道沿 z、+z 朝码头，
 * x 是左右；y=0 是可建地面。门柱、花坛、灯笼、椰树都在通道两侧，这几格不可建
 * （`gateBlocks`），通道本身留给道路。
 */

/** 门洞半宽（通道，可修路）与两侧布景占到的最远处（门柱、花坛、椰树）。 */
export const GATE_PASSAGE_HALF = 1.45
export const GATE_SIDE_REACH = 5.1
/** 布景沿通道方向的进深：门柱前后各一点、椰树往后退一点。 */
const GATE_DEPTH: readonly [number, number] = [-1.3, 1.5]

export interface ArchipelagoEntrance {
  /** 门中心（世界坐标）：码头往岛里第一块两侧都平的地方。 */
  x: number
  z: number
  /** 门的 `rotation.y`：局部 +z（通道朝外那头）对着码头。 */
  rotationY: number
}

const cache = new WeakMap<ArchipelagoLayout, ArchipelagoEntrance>()

export function archipelagoEntrance(layout: ArchipelagoLayout): ArchipelagoEntrance {
  const cached = cache.get(layout)
  if (cached) return cached
  const build = findIsland(layout, 'build')
  const jetty = jettyFor(layout, 'build')!
  const dx = Math.sin(jetty.rotationY),
    dz = Math.cos(jetty.rotationY)
  // 横向：(dz, -dx)。门柱、椰树两侧都要落在平地上，台基才不悬空。
  const flat = (x: number, z: number) => {
    for (let side = -GATE_SIDE_REACH; side <= GATE_SIDE_REACH; side += 0.5)
      for (const along of GATE_DEPTH)
        if (
          islandSurfaceHeight(build, x + dz * side - dx * along, z - dx * side - dz * along) !==
          GROUND_Y
        )
          return false
    return true
  }
  let inland = 1
  while (inland < 20 && !flat(jetty.x - dx * inland, jetty.z - dz * inland)) inland += 0.25
  const entrance = {
    x: jetty.x - dx * inland,
    z: jetty.z - dz * inland,
    rotationY: jetty.rotationY,
  }
  cache.set(layout, entrance)
  return entrance
}

/** 世界坐标这一点是不是压在大门两侧的布景上（门柱、花坛、灯笼、椰树）。 */
export function gateBlocks(
  layout: ArchipelagoLayout,
  x: number,
  z: number,
  centre?: {
    x: number
    z: number
  },
): boolean {
  const gate = archipelagoEntrance(layout)
  const cx = centre?.x ?? gate.x,
    cz = centre?.z ?? gate.z
  const dx = Math.sin(gate.rotationY),
    dz = Math.cos(gate.rotationY)
  const ox = x - cx,
    oz = z - cz
  const along = ox * dx + oz * dz,
    side = ox * dz - oz * dx
  return (
    along > GATE_DEPTH[0] &&
    along < GATE_DEPTH[1] &&
    Math.abs(side) > GATE_PASSAGE_HALF &&
    Math.abs(side) < GATE_SIDE_REACH
  )
}
