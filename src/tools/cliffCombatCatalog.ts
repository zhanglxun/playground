import * as THREE from 'three'
import { POLYFORK_COMBAT_CANDIDATES } from './polyforkCombatCandidates'
import {
  AIR_MODELS,
  BOAT_MODELS,
  ESCORT_MODELS,
  MOTHERSHIP_MODELS,
  OBSTACLE_MODELS,
  PIRATE_CREW,
  SOLDIER_MODELS,
  TIER_MODELS,
  UNIT_MODELS,
} from '../themes/cliffFortress/defense/models'
import { CHAINS, ENEMIES, OBSTACLES, TIERS } from '../themes/cliffFortress/defense/defenseData'

export interface CombatItem {
  id: string
  name: string
  side: '守护方' | '海盗方'
  category: string
  status: string
  description: string
  sourceUrl?: string
  build: () => THREE.Group
}

function group(
  parts: Array<[THREE.BufferGeometry | null | undefined, (readonly number[])?, string?]>,
): THREE.Group {
  const root = new THREE.Group()
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
    side: THREE.DoubleSide,
  })
  for (const [geometry, position, name] of parts) {
    if (!geometry) continue
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = name ?? '模型'
    if (position) mesh.position.set(position[0]!, position[1]!, position[2]!)
    root.add(mesh)
  }
  return root
}
const labels: Record<string, string> = {
  guardboat: '守卫艇',
  gunsloop: '炮艇',
  torpedoboat: '鱼雷艇',
  patrolboat: '巡逻打捞艇',
  lander: '登陆艇',
  rocketboat: '火箭艇',
  jamship: '干扰船',
  submarine: '潜艇',
  ourbiplane: '我方双翼机',
  ourheli: '轻型救援直升机 · Air Ambulance Helicopter',
  gunheli: '武装直升机',
  seabomber: '海上轰炸机',
  guard1: '民兵',
  guard2: '火枪守备队',
  guard3: '机枪守备队',
  shieldman: '盾兵',
  engineer: '工兵',
  heavy: '重装兵',
  pack: '补给箱',
  patrolcar: '巡逻车',
  lootcrate: '战利品箱',
  buoy: '打捞浮标',
  barrage: '阻塞气球站',
  autocannon: '机关炮',
  howitzer: '榴弹炮',
  torpedo: '鱼雷发射器',
  horn: '号角指挥所',
  commandpost: '指挥所',
  opscenter: '作战中心',
  jammer: '干扰站',
  obsballoon: '观测气球站',
  airstrip: '机场',
  helipad: '直升机坪',
}
const activeBoats = new Set([
  'skiff',
  'longboat',
  'gunboat',
  'raider',
  'transport',
  'fireship',
  'bombketch',
  'ram',
  'sapper',
  'smokeboat',
  'guardboat',
  'gunsloop',
  'torpedoboat',
  'patrolboat',
  'lander',
])
const activeAir = new Set(['kite', 'bomballoon', 'ourbiplane', 'ourheli', 'gunheli', 'seabomber'])
const catalog: CombatItem[] = []
for (const [id, build] of Object.entries(TIER_MODELS)) {
  const def = TIERS[id as keyof typeof TIERS]
  catalog.push({
    id: `tier-${id}`,
    name: def?.name ?? labels[id] ?? id,
    side: '守护方',
    category: def ? CHAINS[def.chain].name : '待接入设施与分支',
    status: def ? '战斗数据已定义，使用注册模型' : '仅模型已注册；未列入当前工事数据',
    description: def
      ? `${def.blurb} · ${def.tier} 级 · 第 ${def.unlockAct} 幕`
      : '模型已建立；需核对后续阶段的玩法、渲染与界面接线。',
    build: () => {
      const m = build()
      return group([
        [m.base, undefined, '底座'],
        [m.head, [0, m.headY, 0], '炮头 / 上部'],
      ])
    },
  })
}
for (const [id, build] of Object.entries(OBSTACLE_MODELS)) {
  const def = OBSTACLES[id as keyof typeof OBSTACLES]
  catalog.push({
    id: `obstacle-${id}`,
    name: def?.name ?? id,
    side: '守护方',
    category: '海上障碍',
    status: '战斗数据已定义，使用注册模型',
    description: '海位障碍；展示完整状态，破损状态另需在战斗中验收。',
    build: () => {
      const m = build()
      m.broken?.dispose()
      return group([[m.geometry]])
    },
  })
}
for (const [id, build] of Object.entries(BOAT_MODELS)) {
  const friendly = ['guardboat', 'gunsloop', 'torpedoboat', 'patrolboat'].includes(id)
  const def = ENEMIES[id as keyof typeof ENEMIES]
  catalog.push({
    id: `boat-${id}`,
    name: def?.name ?? labels[id] ?? id,
    side: friendly ? '守护方' : '海盗方',
    category: friendly ? '海防舰队与打捞' : '舰艇',
    status: activeBoats.has(id) ? '已有战斗或后勤接线' : '仅模型已注册；当前战斗接线待核对',
    description:
      id === 'lander'
        ? 'Infantry Landing Craft by Polyfork；减面适配后已用于登陆艇。'
        : def?.name
          ? `海盗舰艇 · ${def.name}`
          : '检查舰首方向、轮廓与阵营识别。',
    sourceUrl:
      id === 'lander' ? 'https://polyfork.dev/asset/infantry-landing-craft-3a45c5' : undefined,
    build: () => group([[build().geometry]]),
  })
}
for (const [id, build] of Object.entries(AIR_MODELS)) {
  const friendly = ['ourbiplane', 'ourheli'].includes(id)
  const def = ENEMIES[id as keyof typeof ENEMIES]
  catalog.push({
    id: `air-${id}`,
    name: def?.name ?? labels[id] ?? id,
    side: friendly ? '守护方' : '海盗方',
    category: '空中单位',
    status: activeAir.has(id)
      ? '已有战斗接线'
      : def
        ? '战斗数据已定义；渲染接线待核对'
        : '仅模型已注册；当前战斗接线待核对',
    description:
      id === 'ourheli'
        ? 'Air Ambulance Helicopter by Polyfork；已减面并接入我方航空队。主旋翼可旋转，尾桨目前为静态。'
        : id === 'kite'
          ? 'Lighter-than-air tender by Polyfork；已减面并替换低空风筝模型，保留原战斗行为。'
          : '静态展示机体和旋翼；飞行动画与游戏镜头中的可读性需另行验收。',
    sourceUrl:
      id === 'ourheli'
        ? 'https://polyfork.dev/asset/air-ambulance-helicopter-ed9acc'
        : id === 'kite'
          ? 'https://polyfork.dev/asset/lighter-than-air-tender-0c7361'
          : undefined,
    build: () => {
      const m = build()
      return group([
        [m.body, undefined, '机体'],
        [m.rotor, m.rotorPivot ?? undefined, '旋翼 / 螺旋桨'],
      ])
    },
  })
}
for (const act of [1, 2, 3] as const) {
  catalog.push({
    id: `mothership-${act}`,
    name: `第 ${act} 幕母船`,
    side: '海盗方',
    category: '母船与护卫舰',
    status: '已有战斗渲染接线',
    description: '展示船体、索具、帆与旗；甲板人员及阶段配件以战斗场景为准。',
    build: () => {
      const m = MOTHERSHIP_MODELS[act]()
      for (const g of m.addons) g?.dispose()
      return group([
        [m.hull, undefined, '船体'],
        [m.rig, undefined, '索具'],
        [m.sails, undefined, '船帆'],
        [m.flag, m.flagPivot, '旗帜'],
      ])
    },
  })
  catalog.push({
    id: `escort-${act}`,
    name: `第 ${act} 幕护卫舰`,
    side: '海盗方',
    category: '母船与护卫舰',
    status: '已有战斗渲染接线',
    description:
      act === 3
        ? 'Hanga Roa Fishing Boat by Polyfork；从原始网格重新减面适配，船首仍需人工视觉验收。'
        : '按时代对照护卫舰的轮廓、火力与母船尺度。',
    sourceUrl: act === 3 ? 'https://polyfork.dev/asset/hanga-roa-fishing-boat-f09534' : undefined,
    build: () => group([[ESCORT_MODELS[act]().geometry]]),
  })
}
for (const [id, build] of Object.entries(SOLDIER_MODELS)) {
  const friendly = id.startsWith('guard')
  catalog.push({
    id: `soldier-${id}`,
    name: labels[id] ?? id,
    side: friendly ? '守护方' : '海盗方',
    category: '地面人员',
    status: '已有战斗渲染接线',
    description: '展示一帧姿势；行动与战斗效果需在游戏中复核。',
    build: () => {
      const m = build()
      m.figures.slice(1).forEach((g) => g.dispose())
      return group([[m.figures[0]]])
    },
  })
}
catalog.push({
  id: 'pirate-crew',
  name: '海盗船员',
  side: '海盗方',
  category: '地面人员',
  status: '母船人员模型',
  description: '展示一帧船员姿势。',
  build: () => {
    const m = PIRATE_CREW()
    m.figures.slice(1).forEach((g) => g.dispose())
    return group([[m.figures[0]]])
  },
})
for (const [id, build] of Object.entries(UNIT_MODELS))
  catalog.push({
    id: `unit-${id}`,
    name: labels[id] ?? id,
    side: '守护方',
    category: '后勤与打捞',
    status: '已有后勤模型接线',
    description: '后勤与战利品相关模型。',
    build: () => group([[build().geometry]]),
  })
export const CLIFF_COMBAT_CATALOG: readonly CombatItem[] = [
  ...catalog,
  ...POLYFORK_COMBAT_CANDIDATES,
]
