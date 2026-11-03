import { useGameStore, type CatchNote } from '../store/gameStore'
import { CATCH_PRESENTATION } from '../themes/shared/boatFishing'
import { FishIcon } from './FishIcon'
import type { FishingOutcome, FishingSnapshot } from '../themes/shared/boatFishing'

interface FishingPanelProps {
  onPress: () => void
  onRelease: () => void
  onCancel: () => void
  /** 左右拉竿按钮：按住拉（`active`），松开停。 */
  onSteer: (direction: -1 | 1, active: boolean) => void
}

const RARITY_LABELS = { common: '普通', uncommon: '少见', rare: '稀有' } as const

/** 鱼的性格小标（规划 1.13.0 T2）：鱼冲的时候挂在提示上，不用读字也认得出「这条不一样」。 */
const BEHAVIOR_BADGES = {
  glider: { icon: '🪁', label: '长冲' },
  clinger: { icon: '🪨', label: '扒底' },
  darter: { icon: '⚡', label: '急转' },
  heavy: { icon: '⚓', label: '沉重' },
} as const

const OUTCOME_TITLES: Record<FishingOutcome, string> = {
  caught: '钓到了！',
  snapped: '线断了',
  'too-early': '太早了，鱼被吓跑了',
  missed: '慢了一步，鱼跑了',
  'gave-up': '放走了',
}

const OUTCOME_HINTS: Record<Exclude<FishingOutcome, 'caught'>, string> = {
  snapped: '鱼冲的时候按提示的方向键顶住，或者先松开 F。',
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
  const catchNote = useGameStore((state) => state.catchNote)
  if (!fishing) return null
  if (fishing.phase === 'ready')
    return (
      <div className={fishing.frenzy ? 'fishing-ready is-frenzy' : 'fishing-ready'} role="status">
        <kbd>F</kbd> 抛竿 · {fishing.frenzy ? '🐟 鱼汛！鱼特别多 · ' : ''}钓点：{fishing.spotLabel}
      </div>
    )
  return (
    <section className="fishing-panel" aria-label="钓鱼" aria-live="polite">
      <FishingPanelBody
        fishing={fishing}
        catchNote={catchNote}
        onPress={onPress}
        onRelease={onRelease}
        onCancel={onCancel}
        onSteer={onSteer}
      />
    </section>
  )
}

/** 面板正文（导出给单测直接渲染，免得经过全局 store）。 */
export function FishingPanelBody({
  fishing,
  catchNote,
  onPress,
  onRelease,
  onCancel,
  onSteer,
}: FishingPanelProps & {
  fishing: Exclude<FishingSnapshot, { phase: 'ready' }>
  catchNote: CatchNote | null
}) {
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
          {fishing.clamped && (
            <p className="fishing-run clamped" role="status">
              <BehaviorBadge behavior="clinger" />
              它扒住礁石了！松开 <kbd>F</kbd> 一下再按
            </p>
          )}
          {fishing.run !== 0 ? (
            <RunCue
              run={fishing.run}
              countering={fishing.countering}
              behavior={fishing.behavior}
              onSteer={onSteer}
            />
          ) : fishing.clamped ? null : (
            <p className="fishing-hint">
              {fishing.tension > 0.8
                ? '张力太高，先松开 F 让它落下来。'
                : fishing.strike === 'perfect' && fishing.progress < 0.3
                  ? '完美提竿！一直按住 F 收线就行。'
                  : '一直按住 F 收线。鱼冲的时候会提示你往哪边拉。'}
            </p>
          )}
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
    case 'found':
      return (
        <>
          <Heading title="找到宝物了！" />
          <div className="fishing-catch fishing-treasure">
            <span className="fishing-treasure-emoji" aria-hidden="true">
              {fishing.emoji}
            </span>
            <strong>{fishing.name}</strong>
            <span className="fishing-rarity rare">宝物</span>
            <p className="fishing-note">{fishing.text}</p>
            <em className="fishing-badge new">已收进图鉴「怪东西」</em>
            <button
              type="button"
              className="fishing-cancel fishing-book-link"
              onClick={() => useGameStore.getState().setFishBookOpen(true, fishing.treasureId)}
            >
              📖 打开图鉴
            </button>
          </div>
        </>
      )
    case 'result': {
      const nearMiss = fishing.escaped?.nearMiss === true
      const oddity = fishing.catch?.collection === 'oddities'
      return (
        <>
          <Heading
            title={
              fishing.catch?.look.shape === 'shark'
                ? '遇见鲸鲨！'
                : oddity
                  ? '捞上来一样怪东西！'
                  : nearMiss
                  ? '差一点！'
                  : OUTCOME_TITLES[fishing.outcome]
            }
          />
          {fishing.catch ? (
            <div className="fishing-catch">
              <FishIcon look={fishing.catch.look} />
              <strong>{fishing.catch.name}</strong>
              <span className={`fishing-rarity ${fishing.catch.rarity}`}>
                {RARITY_LABELS[fishing.catch.rarity]}
              </span>
              <b>{fishing.catch.sizeCm} cm</b>
              {fishing.catch.note && <p className="fishing-note">📜 {fishing.catch.note}</p>}
              {catchNote && <CatchBadge note={catchNote} oddity={oddity} />}
              <button
                type="button"
                className="fishing-cancel fishing-book-link"
                onClick={() =>
                  useGameStore.getState().setFishBookOpen(true, fishing.catch?.speciesId)
                }
              >
                📖 打开图鉴
              </button>
            </div>
          ) : (
            <>
              {fishing.escaped && (
                // 跑掉的那条鱼：只给剪影和稀有度色环，不报名字，留个悬念。
                <div
                  className={`fishing-escaped ${fishing.escaped.rarity}`}
                  aria-label={`跑掉了一条${RARITY_LABELS[fishing.escaped.rarity]}的鱼`}
                >
                  <span className="fishing-escaped-ring">
                    <FishIcon look={fishing.escaped.look} className="fishing-fish is-silhouette" />
                  </span>
                  <span className={`fishing-rarity ${fishing.escaped.rarity}`}>
                    {RARITY_LABELS[fishing.escaped.rarity]}
                  </span>
                </div>
              )}
              <p className="fishing-hint">
                {nearMiss
                  ? '就差一点点！再来一次，鱼冲的时候按提示的方向键顶住。'
                  : OUTCOME_HINTS[fishing.outcome as Exclude<FishingOutcome, 'caught'>]}
              </p>
            </>
          )}
          {fishing.outcome === 'caught' && (fishing.elapsed ?? 0) < CATCH_PRESENTATION.duration ? (
            <button
              type="button"
              className="fishing-action"
              onClick={onCancel}
              disabled={(fishing.elapsed ?? 0) < CATCH_PRESENTATION.protected}
            >
              {(fishing.elapsed ?? 0) < CATCH_PRESENTATION.protected ? '展示渔获…' : '跳过展示'}{' '}
              <kbd>Q</kbd>
            </button>
          ) : (
            <>
              <button
                type="button"
                className={nearMiss ? 'fishing-action is-encouraged' : 'fishing-action'}
                onClick={onPress}
              >
                再钓一次 <kbd>F</kbd>
              </button>
              <small className="fishing-hint">开船离开即可继续航行。</small>
            </>
          )}
        </>
      )
    }
  }
}

/** 图鉴记下这条之后的标记：第一次钓到、破了尺寸纪录，或者第几条。 */
function CatchBadge({ note, oddity = false }: { note: CatchNote; oddity?: boolean }) {
  if (note.isNew && oddity)
    return <em className="fishing-badge new">新发现 · 已收进图鉴「怪东西」</em>
  if (oddity) return <em className="fishing-badge">第 {note.catchCount} 次捞到</em>
  if (note.isNew) return <em className="fishing-badge new">新物种 · 已收入图鉴</em>
  if (note.isRecord) return <em className="fishing-badge record">尺寸纪录！</em>
  return <em className="fishing-badge">图鉴第 {note.catchCount} 条</em>
}

/**
 * 鱼冲的提示：只在鱼冲的那一两秒出现。一整条按钮写明「往哪边拉、按哪个键」，按住它
 * （或键盘 A/←、D/→）就是顶住；顶住时变绿。平时不显示，面板上只剩两根条和收线按钮。
 */
function BehaviorBadge({ behavior }: { behavior: keyof typeof BEHAVIOR_BADGES }) {
  const badge = BEHAVIOR_BADGES[behavior]
  return (
    <span className={`fishing-behavior ${behavior}`} title={badge.label}>
      <span aria-hidden="true">{badge.icon}</span>
      {badge.label}
    </span>
  )
}

function RunCue({
  run,
  behavior,
  countering,
  onSteer,
}: {
  run: -1 | 1
  countering: boolean
  onSteer: FishingPanelProps['onSteer']
  behavior?: Extract<FishingSnapshot, { phase: 'reeling' }>['behavior']
}) {
  const pull = -run as -1 | 1
  const badge = behavior && behavior !== 'default' ? <BehaviorBadge behavior={behavior} /> : null
  return (
    <button
      type="button"
      className={countering ? 'fishing-run holding' : 'fishing-run'}
      onPointerDown={() => onSteer(pull, true)}
      onPointerUp={() => onSteer(pull, false)}
      onPointerLeave={() => onSteer(pull, false)}
    >
      {badge}
      {countering ? (
        '顶住了！继续收线'
      ) : (
        <>
          鱼往{run < 0 ? '左' : '右'}冲！按住 <kbd>{pull < 0 ? 'A ←' : 'D →'}</kbd> 往
          {pull < 0 ? '左' : '右'}拉
        </>
      )}
    </button>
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
