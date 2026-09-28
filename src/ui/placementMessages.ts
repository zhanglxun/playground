import type { PlacementFailureReason } from '../domain/world/MapOccupancy'

export const PLACEMENT_FAILURE_MESSAGES: Record<PlacementFailureReason, string> = {
  'out-of-bounds': '设施超出了地图边界',
  'not-buildable': '这里不是可建造区域',
  'needs-waterfront': '水上设施要贴着海岸建，码头外要有开阔水面',
  occupied: '这里已经有其他设施或道路',
}
