import { archipelagoHeight, shoreDistance, type ArchipelagoLayout } from '../archipelagoGeometry'
import { SEA_CENTRE, archipelagoBerths, isArchipelagoNavigable } from '../archipelagoNavigation'
import { GROUNDS, fishingZoneAt, type FishingGround } from './fishingRules'
import type { FishingSpotCandidate } from './fishingSpots'
import { RIG_SPOT_RING } from './rigGeometry'
import { WRECK_HEADING, WRECK_SPOT_RING } from './wreckShape'
import { CORAL_ARCHIPELAGO_LANDMARKS } from '../coralArchipelagoLandmarks'

/**
 * 钓场的位置（规划 1.14.0 N1），从地形推导，不手写坐标：从群岛中心往钓场的 `bearing` 方向走，
 * 找第一个「四周都是开阔能航行的水、离每座岛都够远、离泊位也远」的点。
 */
export interface GroundSite {
  ground: FishingGround
  x: number
  z: number
}

/** 离每座岛的岸线至少这么远：钓场是「海上」，不是某座岛旁边。 */
const ISLAND_CLEARANCE = 22
const BERTH_CLEARANCE = 20
/** 钓场之间至少隔这么远。 */
const GROUND_SPACING = 50
/** 钓场中心到钓点的距离：钓点围着中心排成一圈。沉船礁的圈大得多，让钓点离开船体和沙洲。 */
const SPOT_RING = 7
const spotRingOf = (ground: FishingGround) =>
  ground.id === 'wreck' ? WRECK_SPOT_RING : ground.id === 'rig' ? RIG_SPOT_RING : SPOT_RING

export function groundSites(layout: ArchipelagoLayout): GroundSite[] {
  const berths = archipelagoBerths(layout)
  const sites: GroundSite[] = []
  for (const ground of GROUNDS) {
    // 场景编辑器里摆好的位置（`ground-<id>`）优先：编辑器保存后就用它，不再从地形推导。
    const placed = CORAL_ARCHIPELAGO_LANDMARKS.find((one) => one.id === `ground-${ground.id}`)
    if (placed) {
      sites.push({ ground, x: placed.position[0], z: placed.position[2] })
      continue
    }
    const ok = (x: number, z: number) => {
      if (!isArchipelagoNavigable(layout, x, z)) return false
      for (const reach of [spotRingOf(ground) + 3, ground.radius]) {
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4
          if (!isArchipelagoNavigable(layout, x + Math.cos(a) * reach, z + Math.sin(a) * reach))
            return false
        }
      }
      if (layout.islands.some((island) => shoreDistance(island, x, z) < ISLAND_CLEARANCE))
        return false
      const home = layout.islands.find((island) => island.id === 'build')
      if (home && shoreDistance(home, x, z) < ground.minHomeDistance) return false
      if (berths.some((berth) => Math.hypot(berth.x - x, berth.z - z) < BERTH_CLEARANCE))
        return false
      return sites.every((site) => Math.hypot(site.x - x, site.z - z) >= GROUND_SPACING)
    }
    let found: GroundSite | null = null
    search: for (const reach of ground.reaches)
      for (const delta of [0, 0.12, -0.12, 0.24, -0.24, 0.4, -0.4, 0.6, -0.6]) {
        const angle = ground.bearing + delta
        const x = SEA_CENTRE.x + Math.cos(angle) * reach,
          z = SEA_CENTRE.z + Math.sin(angle) * reach
        if (ok(x, z)) {
          found = { ground, x, z }
          break search
        }
      }
    if (!found) throw new Error(`找不到钓场 ${ground.id} 的位置`)
    sites.push(found)
  }
  return sites
}

/** 钓场里的钓点候选：围着中心排一圈。 */
export function groundSpotCandidates(layout: ArchipelagoLayout): FishingSpotCandidate[] {
  return groundSites(layout).flatMap((site) =>
    Array.from({ length: 4 }, (_, i) => {
      // 沉船礁的四个钓点绕着船转：船头、船尾各偏一点，两舷各一个，都在沙洲外。
      const angle = (i / 4) * Math.PI * 2 + (site.ground.id === 'wreck' ? WRECK_HEADING + 0.5 : 0.4)
      const ring = spotRingOf(site.ground)
      const x = site.x + Math.cos(angle) * ring,
        z = site.z + Math.sin(angle) * ring
      return {
        x,
        z,
        zone: fishingZoneAt(archipelagoHeight(layout, x, z)),
        ground: site.ground.id,
      }
    }),
  )
}
