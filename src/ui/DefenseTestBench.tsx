import { useState } from 'react'

import { useGameStore } from '../store/gameStore'
import type { DefenseCommand, DefenseView } from '../themes/cliffFortress/defense/defenseController'

/** 测试台：开发版，或网址带 `?defenseTest=1`（给试玩验收用）。 */
const DEFENSE_TEST_MODE =
  import.meta.env.DEV ||
  (typeof location !== 'undefined' && new URLSearchParams(location.search).has('defenseTest'))

/** 右下角的浮动入口；与正式界面完全分开，只在测试模式下挂载。 */
export function DefenseTestEntry({ onCommand }: { onCommand: (c: DefenseCommand) => void }) {
  const view = useGameStore((state) => state.defense)
  if (!DEFENSE_TEST_MODE || !view) return null
  return <DefenseTestEntryView view={view} onCommand={onCommand} />
}

/** 导出给测试直接渲染。 */
export function DefenseTestEntryView({
  view,
  onCommand,
  initiallyOpen = false,
}: {
  view: DefenseView
  onCommand: (c: DefenseCommand) => void
  initiallyOpen?: boolean
}) {
  const [open, setOpen] = useState(initiallyOpen)
  return (
    <div className="defense-test-fab defense-scope">
      <button
        type="button"
        className="defense-test-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        🧪 测试台
      </button>
      {open && <DefenseTestBench view={view} onCommand={onCommand} />}
    </div>
  )
}

/**
 * 测试台（独立入口）：直接跳到某一幕、某一幕的总攻，跳过等待，补金币，防线无敌，海防倍速。
 * 只改海防模拟，不碰全局存档版本（跳幕后的进度照常写进海防自己的存档）。
 */
function DefenseTestBench({
  view,
  onCommand,
}: {
  view: DefenseView
  onCommand: (c: DefenseCommand) => void
}) {
  const test = (action: Extract<DefenseCommand, { type: 'test' }>['action']) =>
    onCommand({ type: 'test', action })
  return (
    <div className="defense-test">
      <p className="defense-test-note">{view.mechanism}</p>
      <div className="defense-test-row">
        {([1, 2, 3] as const).map((act) => (
          <button key={act} type="button" onClick={() => test({ kind: 'jump', act })}>
            第{'一二三'[act - 1]}幕
          </button>
        ))}
        <button type="button" onClick={() => test({ kind: 'jump', act: view.act, climax: true })}>
          本幕总攻
        </button>
      </div>
      <div className="defense-test-row">
        <button type="button" onClick={() => test({ kind: 'assaultNow' })}>
          立即出击
        </button>
        <button type="button" onClick={() => test({ kind: 'coins', amount: 500 })}>
          +500 🪙
        </button>
        <button
          type="button"
          aria-pressed={view.test.invincible}
          onClick={() => test({ kind: 'invincible' })}
        >
          {view.test.invincible ? '无敌 ✓' : '无敌'}
        </button>
      </div>
      <div className="defense-test-row">
        {[1, 3, 6, 10].map((speed) => (
          <button
            key={speed}
            type="button"
            aria-pressed={view.test.speed === speed}
            onClick={() => test({ kind: 'speed', speed })}
          >
            {speed}×
          </button>
        ))}
      </div>
    </div>
  )
}
