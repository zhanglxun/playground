import * as THREE from 'three'
import { bakedGeometry } from '../themes/cliffFortress/defense/models/polyfork/geometry'
import landing from '../themes/cliffFortress/defense/models/polyfork/candidates/infantry-landing-craft-3a45c5.json'
import caique from '../themes/cliffFortress/defense/models/polyfork/candidates/caique-fishing-boat-262c24.json'
import hanga from '../themes/cliffFortress/defense/models/polyfork/candidates/hanga-roa-fishing-boat-f09534.json'
import small from '../themes/cliffFortress/defense/models/polyfork/candidates/small-fishing-boat-4ac0e3.json'
import rowboat from '../themes/cliffFortress/defense/models/polyfork/candidates/rowboat-c42d85.json'
import brigantine from '../themes/cliffFortress/defense/models/polyfork/candidates/pirate-brigantine-c29c57.json'
import fighter from '../themes/cliffFortress/defense/models/polyfork/candidates/single-engine-fighter-a6addf.json'
import scrap from '../themes/cliffFortress/defense/models/polyfork/candidates/scrap-built-aeroplane-65ac95.json'
import helicopter from '../themes/cliffFortress/defense/models/polyfork/candidates/air-ambulance-helicopter-ed9acc.json'
import gun from '../themes/cliffFortress/defense/models/polyfork/candidates/anti-aircraft-gun-93cc80.json'
import tender from '../themes/cliffFortress/defense/models/polyfork/candidates/lighter-than-air-tender-0c7361.json'
import reduced0 from '../themes/cliffFortress/defense/models/polyfork/optimized/infantry-landing-craft-3a45c5.json'
import reduced1 from '../themes/cliffFortress/defense/models/polyfork/optimized/caique-fishing-boat-262c24.json'
import reduced2 from '../themes/cliffFortress/defense/models/polyfork/optimized/hanga-roa-fishing-boat-f09534.json'
import reduced3 from '../themes/cliffFortress/defense/models/polyfork/optimized/small-fishing-boat-4ac0e3.json'
import reduced4 from '../themes/cliffFortress/defense/models/polyfork/optimized/rowboat-c42d85.json'
import reduced5 from '../themes/cliffFortress/defense/models/polyfork/optimized/pirate-brigantine-c29c57.json'
import reduced6 from '../themes/cliffFortress/defense/models/polyfork/optimized/single-engine-fighter-a6addf.json'
import reduced7 from '../themes/cliffFortress/defense/models/polyfork/optimized/scrap-built-aeroplane-65ac95.json'
import reduced8 from '../themes/cliffFortress/defense/models/polyfork/optimized/air-ambulance-helicopter-ed9acc.json'
import reduced9 from '../themes/cliffFortress/defense/models/polyfork/optimized/anti-aircraft-gun-93cc80.json'
import reduced10 from '../themes/cliffFortress/defense/models/polyfork/optimized/lighter-than-air-tender-0c7361.json'
import type { CombatItem } from './cliffCombatCatalog'

const entries: Array<{
  data: {
    source: string
    sourceUrl: string
    sha256: string
    license: string
    credit: string
    meshes: Record<string, { vertices: string; colors: string; indices: string; palette: number[] }>
  }
  name: string
  side: CombatItem['side']
  category: string
  purpose: string
}> = [
  {
    data: landing,
    name: '步兵登陆艇 · Infantry Landing Craft',
    side: '海盗方',
    category: 'Polyfork 候选 · 舰艇',
    purpose: '第三幕装甲登陆艇候选；需适配跳板、炮位与战斗水线。',
  },
  {
    data: caique,
    name: '凯克渔船 · Caique Fishing Boat',
    side: '海盗方',
    category: 'Polyfork 候选 · 舰艇',
    purpose: '渔船或护卫舰候选；需检查时代造型、尺寸及武装。',
  },
  {
    data: hanga,
    name: 'Hanga Roa 渔船 · 原始版',
    side: '海盗方',
    category: 'Polyfork 候选 · 舰艇',
    purpose: '现有第三幕护卫舰的原始来源，用于对照当前穿模问题；并非当前战斗版本。',
  },
  {
    data: small,
    name: '小型渔船 · Small Fishing Boat',
    side: '海盗方',
    category: 'Polyfork 候选 · 舰艇',
    purpose: '第三幕渔船或护卫舰候选；需先减少面数并配置武装。',
  },
  {
    data: rowboat,
    name: '划艇 · Rowboat',
    side: '海盗方',
    category: 'Polyfork 候选 · 舰艇',
    purpose: '小艇或母船携带艇候选；需核对占位、船首方向和水线。',
  },
  {
    data: brigantine,
    name: '双桅海盗船 · Pirate Brigantine',
    side: '海盗方',
    category: 'Polyfork 候选 · 舰艇',
    purpose: '第二幕护卫舰候选；与第二幕母船同海盗风格，需简化并核对锚点。',
  },
  {
    data: fighter,
    name: '单引擎战斗机 · Single-Engine Fighter',
    side: '守护方',
    category: 'Polyfork 候选 · 飞行器',
    purpose: '战斗机候选；需设计阵营、玩法与螺旋桨接线。',
  },
  {
    data: scrap,
    name: '拼装飞机 · Scrap-built aeroplane',
    side: '海盗方',
    category: 'Polyfork 候选 · 飞行器',
    purpose: '海盗飞机候选；需移除非战斗道具、简化并适配旋翼。',
  },
  {
    data: helicopter,
    name: '救援直升机 · Air Ambulance Helicopter',
    side: '守护方',
    category: 'Polyfork 候选 · 飞行器',
    purpose: '新直升机候选；需检查旋翼节点、阵营色及控制方案。',
  },
  {
    data: gun,
    name: '高射炮 · Anti-Aircraft Gun',
    side: '守护方',
    category: 'Polyfork 候选 · 工事',
    purpose: '高射炮候选；需拆分底座与旋转炮架，并适配炮口锚点。',
  },
  {
    data: tender,
    name: '飞艇 · Lighter-than-air tender',
    side: '海盗方',
    category: 'Polyfork 候选 · 飞行器',
    purpose: '飞艇候选：有机舱和推进器，不是普通热气球；需明确用途及时代。',
  },
]
const optimized = [
  reduced0,
  reduced1,
  reduced2,
  reduced3,
  reduced4,
  reduced5,
  reduced6,
  reduced7,
  reduced8,
  reduced9,
  reduced10,
]
const reviewEntries = entries.flatMap((entry) => {
  const reduced = optimized.find((candidate) => candidate.source === entry.data.source)!
  return [entry, { ...entry, data: reduced, name: `${entry.name} · 减面版` }]
})
export const POLYFORK_COMBAT_CANDIDATES: CombatItem[] = reviewEntries.map(
  ({ data, name, side, category, purpose }) => ({
    id: `polyfork-${data.source}${name.endsWith('减面版') ? '-reduced' : ''}`,
    name,
    side,
    category,
    status: name.endsWith('减面版') ? '减面候选 · 需视觉验收' : '原始候选 · 尚未接入战斗',
    description: `${purpose} 保留原始尺度，仅作人工评审；${data.credit}`,
    sourceUrl: `https://polyfork.dev/asset/${data.source}`,
    build: () => {
      const root = new THREE.Group()
      const material = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.82,
        side: THREE.DoubleSide,
      })
      for (const [name, geometry] of Object.entries(data.meshes)) {
        const mesh = new THREE.Mesh(bakedGeometry(geometry, data), material)
        mesh.name = name
        root.add(mesh)
      }
      return root
    },
  }),
)
