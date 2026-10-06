import { useEffect, useState } from 'react'
import { useGameStore } from '../store/gameStore'

/** 把当前教程目标的 metric 映射到应该高亮的真实 UI 元素，按优先级尝试多个候选。 */
function resolveSpotlightSelectors(metric: string): string[] | null {
  // 左侧卡片被收起时「回到公园中心」不在屏幕上，改为指向展开把手。
  if (metric === 'camera:reset')
    return ['[data-tutorial-target="reset-camera"]', '[data-tutorial-target="mission-card-expand"]']
  if (metric === 'camera:moved' || metric === 'camera:zoomed') return ['.game-canvas']
  const built = /^(?:facility|decoration):built:(.+)$/.exec(metric)
  if (built) {
    return [`[data-facility-id="${built[1]}"]`, '[data-tutorial-target="build-drawer-toggle"]']
  }
  if (/^facility:connected:/.test(metric)) {
    return ['[data-tutorial-target="road-tool"]', '[data-tutorial-target="build-drawer-toggle"]']
  }
  return null
}

function isOnScreen(rect: DOMRect): boolean {
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    rect.right > 0 &&
    rect.bottom > 0 &&
    rect.left < window.innerWidth &&
    rect.top < window.innerHeight
  )
}

function findSpotlightRect(selectors: string[]): DOMRect | null {
  for (const selector of selectors) {
    const element = document.querySelector(selector)
    if (!element) continue
    const rect = element.getBoundingClientRect()
    if (isOnScreen(rect)) return rect
  }
  return null
}

function sameRect(a: DOMRect | null, b: DOMRect | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height
}

/** 教程进行中，用一个跟随真实 UI 元素的高亮框 + 文字气泡指出玩家该点哪里，取代纯文字目标。 */
export function TutorialSpotlight() {
  const currentMission = useGameStore((state) => state.missions.currentMission)
  const objective = currentMission?.objectives.find((item) => !item.completed) ?? null
  const selectors = objective ? resolveSpotlightSelectors(objective.metric) : null
  const selectorKey = selectors?.join('|') ?? ''
  const [rect, setRect] = useState<DOMRect | null>(null)

  useEffect(() => {
    const selectorList = selectorKey ? selectorKey.split('|') : null
    let frame: number
    const tick = () => {
      setRect((prev) => {
        const next = selectorList ? findSpotlightRect(selectorList) : null
        return sameRect(prev, next) ? prev : next
      })
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [selectorKey])

  if (!rect || !objective) return null

  // 高亮框整体夹在视口内：目标本身贴边（如整个画布）时，向外扩的边距不能把框推出屏幕。
  const pad = 8
  const top = Math.max(0, rect.top - pad)
  const left = Math.max(0, rect.left - pad)
  const width = Math.max(0, Math.min(window.innerWidth, rect.right + pad) - left)
  const height = Math.max(0, Math.min(window.innerHeight, rect.bottom + pad) - top)
  const labelInside = top <= 0

  return (
    <div className="tutorial-spotlight" style={{ top, left, width, height }}>
      <span
        className={labelInside ? 'tutorial-spotlight-label inside' : 'tutorial-spotlight-label'}
      >
        👉 {objective.label}
      </span>
    </div>
  )
}
