import { useEffect, useRef, useState } from 'react'

import type { DefenseView } from '../themes/cliffFortress/defense/defenseController'
import { WALLET_DELTA_MS, fleetLine, formatWalletDelta, mergeWalletDelta } from './defenseHudText'

/**
 * 左上角主金额位（有海防的主题）：显示海防钱包。金额一变就短暂闪色，并浮出 `+N` / `−N`，
 * 只有数字文字，没有光晕与拖尾；0.8 秒内淡出，期间连续变动合并成一个数。
 */
export function DefenseWallet({ coins }: { coins: number }) {
  const previous = useRef(coins)
  const pending = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [flash, setFlash] = useState<{ delta: number; seq: number } | null>(null)

  useEffect(() => {
    const change = coins - previous.current
    previous.current = coins
    if (change === 0) return
    pending.current = mergeWalletDelta(pending.current, change)
    const delta = pending.current
    setFlash((old) => ({ delta, seq: (old?.seq ?? 0) + 1 }))
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      pending.current = 0
      timer.current = null
      setFlash(null)
    }, WALLET_DELTA_MS)
  }, [coins])

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const shown = flash && flash.delta !== 0 ? flash : null
  const tone = shown ? (shown.delta > 0 ? 'gain' : 'spend') : ''
  return (
    <span
      key={shown ? `flash-${shown.seq}` : 'idle'}
      className={`resource-coins defense-wallet${tone ? ` is-${tone}` : ''}`}
      aria-label={`海防金币 ${coins}`}
    >
      <span aria-hidden="true">🪙 {coins}</span>
      {shown && (
        <span className={`defense-wallet-delta ${tone}`} aria-hidden="true">
          {formatWalletDelta(shown.delta)}
        </span>
      )}
    </span>
  )
}

/** 左侧面板里的「母船动向」块，版式同珊瑚群岛的火箭发射条；只在有海防且对局进行中时出现。 */
export function FleetStatusCard({ view }: { view: DefenseView | null }) {
  if (!view || view.phase !== 'play') return null
  const line = fleetLine(view)
  return (
    <div
      className={line.urgent ? 'fleet-card is-urgent' : 'fleet-card'}
      role="status"
      aria-live="polite"
      aria-label={`母船动向：${line.text}`}
    >
      <span className="fleet-card-icon" aria-hidden="true">
        🏴‍☠️
      </span>
      <span className="fleet-card-text">{line.text}</span>
    </div>
  )
}
