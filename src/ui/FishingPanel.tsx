import { useGameStore } from '../store/gameStore'
import type { FishingOutcome, FishingSnapshot } from '../themes/shared/boatFishing'

interface FishingPanelProps {
  onPress: () => void
  onRelease: () => void
  onCancel: () => void
  /** 左右拉竿按钮：按住拉（`active`），松开停。 */
  onSteer: (direction: -1 | 1, active: boolean) => void
}

const RARITY_LABELS = { common: '普通', uncommon: '少见', rare: '稀有' } as const

const OUTCOME_TITLES: Record<FishingOutcome, string> = {
  caught: '钓到了！',
  snapped: '线断了',
  'too-early': '太早了，鱼被吓跑了',
  missed: '慢了一步，鱼跑了',
  'gave-up': '放走了',
}

const OUTCOME_HINTS: Record<Exclude<FishingOutcome, 'caught'>, string> = {
  snapped: '张力条到红色就松手，等它回落再收。',
  'too-early': '浮标轻轻点一下是试探，整个沉下去才是咬钩。',
  missed: '浮标沉下去之后要马上提竿。',
  'gave-up': '这个钓点还有鱼，可以再试一次。',
}

/**
 * 钓鱼面板（对标参考视频 探索4/9 的卡片流程）。和物件面板同一套白卡片语言。
 * 键盘 F / Q 与面板按钮等价：按钮的按下/松开直接驱动收线，鼠标也能钓。
 */
export function FishingPanel({ onPress, onRelease, onCancel, onSteer }: FishingPanelProps) {
  const fishing = useGameStore((state) => state.fishing)
  if (!fishing) return null
  if (fishing.phase === 'ready')
    return (
      <div className="fishing-ready" role="status">
        <kbd>F</kbd> 抛竿 · 钓点：{fishing.spotLabel}
      </div>
    )
  return (
    <section className="fishing-panel" aria-label="钓鱼" aria-live="polite">
      <Body
        fishing={fishing}
        onPress={onPress}
        onRelease={onRelease}
        onCancel={onCancel}
        onSteer={onSteer}
      />
    </section>
  )
}

function Body({
  fishing,
  onPress,
  onRelease,
  onCancel,
  onSteer,
}: FishingPanelProps & { fishing: Exclude<FishingSnapshot, { phase: 'ready' }> }) {
  switch (fishing.phase) {
    case 'casting':
      return (
        <>
          <Heading title="看准时机抛竿" onCancel={onCancel} cancelLabel="收竿" />
          <div className="fishing-bar" aria-label="抛竿力度">
            <span
              className="fishing-bar-ideal"
              style={{
                left: `${fishing.idealMin * 100}%`,
                width: `${(fishing.idealMax - fishing.idealMin) * 100}%`,
              }}
            />
            <span className="fishing-bar-marker" style={{ left: `${fishing.power * 100}%` }} />
          </div>
          <div className="fishing-bar-scale">
            <span>近</span>
            <span>落进圈心</span>
            <span>远</span>
          </div>
          <button type="button" className="fishing-action" onClick={onPress}>
            抛竿 <kbd>F</kbd>
          </button>
        </>
      )
    case 'waiting':
      return (
        <>
          <Heading
            title={fishing.biting ? '咬钩了！快提竿' : fishing.nibble ? '有动静……' : '等鱼上钩……'}
            onCancel={onCancel}
            cancelLabel="收竿"
          />
          <p className="fishing-hint">
            {fishing.perfect ? '完美抛竿！鱼会来得快一些。' : '浮标整个沉下去才是咬钩。'}
          </p>
          <button
            type="button"
            className={fishing.biting ? 'fishing-action urgent' : 'fishing-action'}
            onClick={onPress}
          >
            提竿 <kbd>F</kbd>
          </button>
        </>
      )
    case 'reeling':
      return (
        <>
          <Heading title="收线" onCancel={onCancel} cancelLabel="放弃" />
          <Meter label="收线进度" value={fishing.progress} className="progress" />
          <Meter
            label="鱼线张力"
            value={fishing.tension}
            className={fishing.tension > 0.8 ? 'tension danger' : 'tension'}
            zones
          />
          <RunCue run={fishing.run} countering={fishing.countering} onSteer={onSteer} />
          <p className="fishing-hint">
            {fishing.tension > 0.8
              ? '要断了！快松手！'
              : fishing.countering
                ? '顶住了！趁现在收线。'
                : fishing.run !== 0
                  ? `鱼往${fishing.run < 0 ? '左' : '右'}冲，按住 ${fishing.run < 0 ? 'D / →' : 'A / ←'} 往反方向拉。`
                  : fishing.strike === 'perfect' && fishing.progress < 0.3
                    ? '完美提竿！先拿下一截。'
                    : '按住收线，松手放线。'}
          </p>
          <button
            type="button"
            className="fishing-action"
            onPointerDown={onPress}
            onPointerUp={onRelease}
            onPointerLeave={onRelease}
          >
            按住收线 <kbd>F</kbd>
          </button>
        </>
      )
    case 'result':
      return (
        <>
          <Heading title={OUTCOME_TITLES[fishing.outcome]} />
          {fishing.catch ? (
            <div className="fishing-catch">
              <FishIcon color={fishing.catch.color} />
              <strong>{fishing.catch.name}</strong>
              <span className={`fishing-rarity ${fishing.catch.rarity}`}>
                {RARITY_LABELS[fishing.catch.rarity]}
              </span>
              <b>{fishing.catch.sizeCm} cm</b>
            </div>
          ) : (
            <p className="fishing-hint">
              {OUTCOME_HINTS[fishing.outcome as Exclude<FishingOutcome, 'caught'>]}
            </p>
          )}
          <button type="button" className="fishing-action" onClick={onPress}>
            再钓一次 <kbd>F</kbd>
          </button>
          <small className="fishing-hint">开船离开即可继续航行。</small>
        </>
      )
  }
}

/**
 * 鱼冲的方向和两个拉竿按钮：鱼往哪边冲，那一侧的箭头亮起；往反方向的按钮按住就是顶住。
 * 键盘 A/← 与 D/→ 等价。
 */
function RunCue({
  run,
  countering,
  onSteer,
}: {
  run: -1 | 0 | 1
  countering: boolean
  onSteer: FishingPanelProps['onSteer']
}) {
  const button = (direction: -1 | 1, label: string, key: string) => (
    <button
      type="button"
      className={[
        'fishing-steer',
        run === -direction ? 'wanted' : '',
        countering && run === -direction ? 'holding' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label={`往${label}拉竿`}
      onPointerDown={() => onSteer(direction, true)}
      onPointerUp={() => onSteer(direction, false)}
      onPointerLeave={() => onSteer(direction, false)}
    >
      {direction < 0 ? '←' : ''} 往{label}拉 <kbd>{key}</kbd> {direction > 0 ? '→' : ''}
    </button>
  )
  return (
    <div className="fishing-run" aria-label="拉竿方向">
      {button(-1, '左', 'A')}
      <span className={`fishing-run-fish ${run < 0 ? 'left' : run > 0 ? 'right' : ''}`}>
        {run < 0 ? '◀ 鱼' : run > 0 ? '鱼 ▶' : '鱼'}
      </span>
      {button(1, '右', 'D')}
    </div>
  )
}

function Heading({
  title,
  onCancel,
  cancelLabel,
}: {
  title: string
  onCancel?: () => void
  cancelLabel?: string
}) {
  return (
    <header className="fishing-heading">
      <strong>{title}</strong>
      {onCancel && (
        <button type="button" className="fishing-cancel" onClick={onCancel}>
          {cancelLabel} <kbd>Q</kbd>
        </button>
      )}
    </header>
  )
}

function Meter({
  label,
  value,
  className,
  zones = false,
}: {
  label: string
  value: number
  className: string
  zones?: boolean
}) {
  return (
    <div className={`fishing-meter ${className}`}>
      <div className="fishing-meter-label">
        <span>{label}</span>
        <span>{Math.round(Math.min(1, value) * 100)}%</span>
      </div>
      <div className="fishing-meter-track">
        {zones && (
          <>
            <span className="fishing-zone warning" />
            <span className="fishing-zone break" />
          </>
        )}
        <span className="fishing-meter-fill" style={{ width: `${Math.min(1, value) * 100}%` }} />
      </div>
    </div>
  )
}

function FishIcon({ color }: { color: string }) {
  return (
    <svg className="fishing-fish" viewBox="0 0 64 32" aria-hidden="true">
      <path d="M6 16 C14 3 38 2 50 16 C38 30 14 29 6 16 Z" fill={color} />
      <path d="M48 16 L62 6 L59 16 L62 26 Z" fill={color} opacity="0.85" />
      <circle cx="16" cy="13.5" r="2.4" fill="#1d2a35" />
      <path
        d="M24 10 C27 14 27 18 24 22"
        stroke="#fff"
        strokeWidth="1.6"
        fill="none"
        opacity="0.5"
      />
    </svg>
  )
}
