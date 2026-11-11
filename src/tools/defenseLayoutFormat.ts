import type { DefenseLayout, LayoutGateId } from '../themes/cliffFortress/defense/defenseLayout'
import { formatNumber } from './landmarkModuleFormat'

export { DEFENSE_LAYOUT_FILE_MARKER, DEFENSE_LAYOUT_PATHS } from './sceneEditorSaveTargets'

const GATE_ORDER: readonly LayoutGateId[] = ['beach', 'shoal', 'fortGate', 'lighthouse']
const n = (v: number) => formatNumber(Math.round(v * 1000) / 1000)

/** 生成 `defenseLayout.ts` 的完整内容。类型声明部分原样保留，只重写 `DEFENSE_LAYOUT` 常量。 */
export function formatDefenseLayout(layout: DefenseLayout, header: string): string {
  const gates = GATE_ORDER.map((id) => {
    const g = layout.gates[id]
    return `    ${id}: { x: ${n(g.x)}, z: ${n(g.z)}, act: ${g.act} },`
  }).join('\n')
  const ring = layout.ring
    ? `[\n${layout.ring.map(([x, z]) => `    [${n(x)}, ${n(z)}],`).join('\n')}\n  ]`
    : 'null'
  const march = GATE_ORDER.map((id) => {
    const pts = layout.march[id]
    return pts.length === 0
      ? `    ${id}: [],`
      : `    ${id}: [\n${pts.map(([x, z]) => `      [${n(x)}, ${n(z)}],`).join('\n')}\n    ],`
  }).join('\n')
  const sea = GATE_ORDER.map((id) => {
    const pts = layout.sea[id]
    return pts.length === 0
      ? `    ${id}: [],`
      : `    ${id}: [\n${pts.map(([x, z]) => `      [${n(x)}, ${n(z)}],`).join('\n')}\n    ],`
  }).join('\n')
  return `${header}export const DEFENSE_LAYOUT: DefenseLayout = {
  gates: {
${gates}
  },
  hq: [${n(layout.hq[0])}, ${n(layout.hq[1])}],
  march: {
${march}
  },
  sea: {
${sea}
  },
  ring: ${ring},
}
`
}

/** 现存文件里 `export const DEFENSE_LAYOUT` 之前的全部内容（标记、注释、类型声明）。 */
export function defenseLayoutHeader(currentSource: string): string {
  const at = currentSource.indexOf('export const DEFENSE_LAYOUT')
  return at < 0 ? currentSource : currentSource.slice(0, at)
}
