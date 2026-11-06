import { useGameStore, type BoxNote, type CatchNote } from '../store/gameStore'
import { CATCH_PRESENTATION } from '../themes/shared/boatFishing'
import { FishIcon } from './FishIcon'
import { GAMEPAD_KEYS, KEYBOARD_KEYS, type KeyLabels } from './keyLabels'
import type {
  BoxReveal,
  FishingChart,
  FishingOutcome,
  FishingSnapshot,
} from '../themes/shared/boatFishing'

interface FishingPanelProps {
  onPress: () => void
  onRelease: () => void
  onCancel: () => void
  /** 左右拉竿按钮：按住拉（`active`），松开停。 */
  onSteer: (direction: -1 | 1, active: boolean) => void
  /** 「开箱」按钮（同键盘空格、手柄 Y，规划 1.15.0）。 */
  onOpenBox?: () => void
}

const RARITY_LABELS = { common: '普通', uncommon: '少见', rare: '稀有' } as const

/** 鱼的性格小标（规划 1.13.0 T2）：鱼冲的时候挂在提示上，不用读字也认得出「这条不一样」。 */
const BEHAVIOR_BADGES = {
  glider: { icon: '🪁', label: '长冲' },
  clinger: { icon: '🪨', label: '扒底' },
  darter: { icon: '⚡', label: '急转' },
  heavy: { icon: '⚓', label: '沉重' },
} as const

/** 找到东西的卡片：宝物、海图碎片、新钓场各有各的标题和收进的那一页。 */
const FOUND_TEXT = {
  treasure: { title: '找到宝物了！', tag: '宝物', badge: '已收进图鉴「怪东西」' },
  chart: { title: '找到海图碎片了！', tag: '海图', badge: '已收进图鉴「海图」' },
  ground: { title: '到了新钓场！', tag: '钓场', badge: '已记进图鉴「海图」' },
} as const

const OUTCOME_TITLES: Record<FishingOutcome, string> = {
  caught: '钓到了！',
  snapped: '线断了',
  'too-early': '太早了，鱼被吓跑了',
  missed: '慢了一步，鱼跑了',
  'gave-up': '放走了',
}


const outcomeHint = (outcome: Exclude<FishingOutcome, 'caught'>, keys: KeyLabels) =>
  ({
    snapped: `鱼冲的时候按提示的方向顶住，或者先松开 ${keys.action}。`,
    'too-early': '浮标轻轻点一下是试探，整个沉下去才是咬钩。',
    missed: '浮标沉下去之后要马上提竿。',
    'gave-up': '这个钓点还有鱼，可以再试一次。',
  })[outcome]

/**
 * 钓鱼面板（对标参考视频 探索4/9 的卡片流程）。和物件面板同一套白卡片语言。
 * 键盘 F / Q 与面板按钮等价：按钮的按下/松开直接驱动收线，鼠标也能钓。
 */
export function FishingPanel({ onPress, onRelease, onCancel, onSteer, onOpenBox }: FishingPanelProps) {
  const fishing = useGameStore((state) => state.fishing)
  const catchNote = useGameStore((state) => state.catchNote)
  const boxNote = useGameStore((state) => state.boxNote)
  const gamepad = useGameStore((state) => state.lastInputDevice === 'gamepad')
  const nintendo = useGameStore((state) => state.gamepadLayout === 'nintendo')
  // 任天堂布局的上方按钮印着 X（同 `BoatHud` 的停靠键）。
  const keys = gamepad ? (nintendo ? { ...GAMEPAD_KEYS, open: 'X' } : GAMEPAD_KEYS) : KEYBOARD_KEYS
  if (!fishing) return null
  if (fishing.phase === 'box-ready')
    return <BoxReadyBar fishing={fishing} keys={keys} onPress={onPress} onOpenBox={onOpenBox} />
  if (fishing.phase === 'ready')
    return (
      <div className={fishing.frenzy ? 'fishing-ready is-frenzy' : 'fishing-ready'} role="status">
        <kbd>{keys.action}</kbd> 抛竿 · {fishing.frenzy ? '🐟 鱼汛！鱼特别多 · ' : ''}钓点：{fishing.spotLabel}
      </div>
    )
  return (
    <section className="fishing-panel" aria-label="钓鱼" aria-live="polite">
      <FishingPanelBody
        fishing={fishing}
        catchNote={catchNote}
        boxNote={boxNote}
        keys={keys}
        onPress={onPress}
        onRelease={onRelease}
        onCancel={onCancel}
        onSteer={onSteer}
        onOpenBox={onOpenBox}
      />
    </section>
  )
}

/** 面板正文（导出给单测直接渲染，免得经过全局 store）。 */
export function FishingPanelBody({
  fishing,
  catchNote,
  boxNote = null,
  onPress,
  onRelease,
  onCancel,
  onSteer,
  onOpenBox,
  keys = KEYBOARD_KEYS,
}: FishingPanelProps & {
  fishing: Exclude<FishingSnapshot, { phase: 'ready' }>
  catchNote: CatchNote | null
  boxNote?: BoxNote | null
  keys?: KeyLabels
}) {
  // 正在钓鱼时旁边漂来一只箱子：多一个「开箱」按钮（先收线再开箱）。
  const openButton =
    'boxReady' in fishing && fishing.boxReady ? (
      <button type="button" className="fishing-cancel fishing-open-box" onClick={onOpenBox}>
        🎁 {fishing.phase === 'waiting' ? '收线去开箱' : '开箱'} <kbd>{keys.open}</kbd>
      </button>
    ) : null
  switch (fishing.phase) {
    case 'box-ready':
      return <BoxReadyBar fishing={fishing} keys={keys} onPress={onPress} onOpenBox={onOpenBox} />
    case 'box':
      return (
        <BoxPanel
          fishing={fishing}
          note={boxNote}
          keys={keys}
          onPress={onPress}
          onCancel={onCancel}
          onOpenBox={onOpenBox}
        />
      )
    case 'casting':
      return (
        <>
          <Heading title="看准时机抛竿" onCancel={onCancel} cancelLabel="收竿" cancelKey={keys.cancel} />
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
            抛竿 <kbd>{keys.action}</kbd>
          </button>
          {openButton}
        </>
      )
    case 'waiting':
      return (
        <>
          <Heading
            title={fishing.biting ? '咬钩了！快提竿' : fishing.nibble ? '有动静……' : '等鱼上钩……'}
            onCancel={onCancel}
            cancelLabel="收竿"
            cancelKey={keys.cancel}
          />
          <p className="fishing-hint">
            {fishing.perfect ? '完美抛竿！鱼会来得快一些。' : '浮标整个沉下去才是咬钩。'}
          </p>
          <button
            type="button"
            className={fishing.biting ? 'fishing-action urgent' : 'fishing-action'}
            onClick={onPress}
          >
            提竿 <kbd>{keys.action}</kbd>
          </button>
          {openButton}
        </>
      )
    case 'reeling':
      return (
        <>
          <Heading title="收线" onCancel={onCancel} cancelLabel="放弃" cancelKey={keys.cancel} />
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
              它扒住礁石了！松开 <kbd>{keys.action}</kbd> 一下再按
            </p>
          )}
          {fishing.run !== 0 ? (
            <RunCue
              run={fishing.run}
              countering={fishing.countering}
              behavior={fishing.behavior}
              keys={keys}
              onSteer={onSteer}
            />
          ) : fishing.clamped ? null : (
            <p className="fishing-hint">
              {fishing.tension > 0.8
                ? `张力太高，先松开 ${keys.action} 让它落下来。`
                : fishing.strike === 'perfect' && fishing.progress < 0.3
                  ? `完美提竿！一直按住 ${keys.action} 收线就行。`
                  : `一直按住 ${keys.action} 收线。鱼冲的时候会提示你往哪边拉。`}
            </p>
          )}
          <button
            type="button"
            className="fishing-action"
            onPointerDown={onPress}
            onPointerUp={onRelease}
            onPointerLeave={onRelease}
          >
            按住收线 <kbd>{keys.action}</kbd>
          </button>
        </>
      )
    case 'found': {
      const found = FOUND_TEXT[fishing.kind ?? 'treasure']
      return (
        <>
          <Heading title={found.title} />
          <div className="fishing-catch fishing-treasure">
            <span className="fishing-treasure-emoji" aria-hidden="true">
              {fishing.emoji}
            </span>
            <strong>{fishing.name}</strong>
            <span className="fishing-rarity rare">{found.tag}</span>
            <p className="fishing-note">{fishing.text}</p>
            <em className="fishing-badge new">{found.badge}</em>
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
    }
    case 'result': {
      const nearMiss = fishing.escaped?.nearMiss === true
      const oddity = fishing.catch?.collection === 'oddities'
      const keepsake = fishing.catch?.collection === 'keepsakes'
      const shiny = fishing.catch?.shiny === true
      return (
        <>
          <Heading
            title={
              shiny
                ? '✨ 钓到异色的了！'
                : fishing.catch?.look.shape === 'shark'
                  ? '遇见鲸鲨！'
                  : oddity
                    ? '捞上来一样怪东西！'
                    : keepsake
                      ? '捞到一件小收藏！'
                      : nearMiss
                        ? '差一点！'
                        : OUTCOME_TITLES[fishing.outcome]
            }
          />
          {fishing.catch ? (
            <div className={shiny ? 'fishing-catch is-shiny' : 'fishing-catch'}>
              <FishIcon look={fishing.catch.look} />
              <strong>
                {shiny && <span aria-hidden="true">✨ </span>}
                {fishing.catch.name}
              </strong>
              <span className={`fishing-rarity ${fishing.catch.rarity}`}>
                {RARITY_LABELS[fishing.catch.rarity]}
              </span>
              <b>{fishing.catch.sizeCm} cm</b>
              {shiny && (
                <em className="fishing-badge shiny">
                  {catchNote?.shinyNew ? '异色 · 图鉴里的「异色」点亮了！' : '异色 · 好难得！'}
                </em>
              )}
              {fishing.catch.chart && <ChartMap chart={fishing.catch.chart} />}
              {fishing.catch.note && <p className="fishing-note">📜 {fishing.catch.note}</p>}
              {catchNote && <CatchBadge note={catchNote} oddity={oddity} keepsake={keepsake} />}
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
                  ? '就差一点点！再来一次，鱼冲的时候按提示的方向顶住。'
                  : outcomeHint(fishing.outcome as Exclude<FishingOutcome, 'caught'>, keys)}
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
              <kbd>{keys.cancel}</kbd>
            </button>
          ) : (
            <>
              {openButton ? (
                // 旁边有箱子：F 先开箱（规划 §12.4），按钮跟着改。
                <button type="button" className="fishing-action" onClick={onOpenBox}>
                  🎁 开箱 <kbd>{keys.action}</kbd>
                </button>
              ) : (
                <button
                  type="button"
                  className={nearMiss ? 'fishing-action is-encouraged' : 'fishing-action'}
                  onClick={onPress}
                >
                  再钓一次 <kbd>{keys.action}</kbd>
                </button>
              )}
              <small className="fishing-hint">开船离开即可继续航行。</small>
            </>
          )}
        </>
      )
    }
  }
}

/** 图鉴记下这条之后的标记：第一次钓到、破了尺寸纪录，或者第几条。 */
function CatchBadge({
  note,
  oddity = false,
  keepsake = false,
}: {
  note: CatchNote
  oddity?: boolean
  keepsake?: boolean
}) {
  if (keepsake) {
    const progress = note.keepsakes ? `（${note.keepsakes[0]}/${note.keepsakes[1]}）` : ''
    if (note.isNew && note.keepsakes && note.keepsakes[0] >= note.keepsakes[1])
      return <em className="fishing-badge new">🎉 小收藏全部集齐了！{progress}</em>
    if (note.isNew) return <em className="fishing-badge new">新收藏 · 已放进图鉴「小收藏」{progress}</em>
    return <em className="fishing-badge">又捞到一件，第 {note.catchCount} 次</em>
  }
  if (note.isNew && oddity)
    return <em className="fishing-badge new">新发现 · 已收进图鉴「怪东西」</em>
  if (oddity) return <em className="fishing-badge">第 {note.catchCount} 次捞到</em>
  if (note.isNew) return <em className="fishing-badge new">新物种 · 已收入图鉴</em>
  if (note.isRecord)
    return (
      <em className="fishing-badge record">
        🏆 新纪录！
        {note.previousBestCm !== undefined ? `比以前最大的 ${note.previousBestCm} cm 还大` : ''}
      </em>
    )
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
  keys,
}: {
  keys: KeyLabels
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
          鱼往{run < 0 ? '左' : '右'}冲！按住 <kbd>{pull < 0 ? keys.left : keys.right}</kbd> 往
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
  cancelKey = KEYBOARD_KEYS.cancel,
}: {
  title: string
  onCancel?: () => void
  cancelLabel?: string
  cancelKey?: string
}) {
  return (
    <header className="fishing-heading">
      <strong>{title}</strong>
      {onCancel && (
        <button type="button" className="fishing-cancel" onClick={onCancel}>
          {cancelLabel} <kbd>{cancelKey}</kbd>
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

/**
 * 漂流瓶里的小地图（规划 1.14.0 N2）：群岛的岛按画面方向摆好，目标岛上一个闪烁的点，
 * 小艇一个小点。孩子不用读纸条，看图就知道往哪儿开。
 */
export function ChartMap({ chart }: { chart: FishingChart }) {
  const points = [...chart.islands.flatMap((i) => [i.x - i.r, i.x + i.r]), chart.target.x, chart.boat.x]
  const ys = [...chart.islands.flatMap((i) => [i.y - i.r, i.y + i.r]), chart.target.y, chart.boat.y]
  const pad = 8
  const x0 = Math.min(...points) - pad,
    x1 = Math.max(...points) + pad,
    y0 = Math.min(...ys) - pad,
    y1 = Math.max(...ys) + pad
  const unit = Math.max(x1 - x0, y1 - y0) / 100
  return (
    <svg
      className="fishing-chart"
      viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`}
      role="img"
      aria-label="小地图：闪烁的地方就是要去的地方"
    >
      <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} rx={6 * unit} className="fishing-chart-sea" />
      {chart.islands.map((island, index) => (
        <ellipse
          key={index}
          cx={island.x}
          cy={island.y}
          rx={island.r}
          ry={island.r * 0.75}
          className="fishing-chart-island"
        />
      ))}
      <circle cx={chart.boat.x} cy={chart.boat.y} r={2.4 * unit} className="fishing-chart-boat" />
      <circle cx={chart.target.x} cy={chart.target.y} r={4 * unit} className="fishing-chart-target" />
      <text
        x={chart.target.x}
        y={chart.target.y}
        fontSize={9 * unit}
        textAnchor="middle"
        dominantBaseline="central"
      >
        {chart.emoji}
      </text>
    </svg>
  )
}

const BOX_STAGE_TITLES = {
  retract: '先把鱼线收回来……',
  hook: '甩竿，钩住箱子！',
  pull: '收杆，把箱子拉过来……',
  shake: '咚、咚、咚……',
  pop: '打开啦！',
  reveal: '哇——',
} as const

const TIER_TITLES: Record<BoxReveal['tier'], string> = {
  hidden: '🌟 隐藏款！金光闪闪！',
  rare: '✨ 稀有玩具！',
  common: '开到玩具了！',
  empty: '空箱子……可是有惊喜！',
}
const TIER_TAGS: Record<BoxReveal['tier'], string> = {
  hidden: '隐藏款',
  rare: '稀有',
  common: '普通',
  empty: '空箱子',
}

/**
 * 停在漂着的箱子旁边（规划 1.15.0）：一条提示 + 「开箱」按钮。箱子能开时 F / 空格都开箱；
 * 冷却中显示倒计时，旁边有钓点就可以先钓鱼。
 */
function BoxReadyBar({
  fishing,
  keys,
  onPress,
  onOpenBox,
}: {
  fishing: Extract<FishingSnapshot, { phase: 'box-ready' }>
  keys: KeyLabels
  onPress: () => void
  onOpenBox?: () => void
}) {
  const waiting = fishing.cooldown > 0
  return (
    <div className="fishing-ready is-box" role="status">
      {waiting ? (
        <>
          🎁 下一只箱子 {fishing.cooldown} 秒后能开
          {fishing.spotLabel && (
            <button type="button" className="fishing-cancel" onClick={onPress}>
              抛竿 <kbd>{keys.action}</kbd>
            </button>
          )}
        </>
      ) : (
        <button type="button" className="fishing-cancel fishing-open-box" onClick={onOpenBox}>
          🎁 开箱 <kbd>{keys.action}</kbd> / <kbd>{keys.open}</kbd>
        </button>
      )}
      <small>
        水里 {fishing.boxes} 只 · 船上 {fishing.deck} 只
      </small>
    </div>
  )
}

/** 开箱的面板：钩箱、拉箱、抖、弹盖时一句话；开出来以后是卡片。 */
function BoxPanel({
  fishing,
  note,
  keys,
  onPress,
  onCancel,
  onOpenBox,
}: {
  fishing: Extract<FishingSnapshot, { phase: 'box' }>
  note: BoxNote | null
  keys: KeyLabels
  onPress: () => void
  onCancel: () => void
  onOpenBox?: () => void
}) {
  const reveal = fishing.reveal
  if (fishing.stage !== 'card' || !reveal)
    return (
      <Heading
        title={BOX_STAGE_TITLES[fishing.stage as keyof typeof BOX_STAGE_TITLES] ?? '开箱'}
        // 钩箱、拉箱时可以放弃（箱子回到水里）；箱子开了以后玩具飘出来时可以直接看卡片。
        {...(fishing.stage === 'hook' || fishing.stage === 'pull' || fishing.stage === 'retract'
          ? { onCancel, cancelLabel: '放弃', cancelKey: keys.cancel }
          : fishing.stage === 'reveal'
            ? { onCancel, cancelLabel: '直接看', cancelKey: keys.cancel }
            : {})}
      />
    )
  const mine = note?.id === reveal.id ? note : null
  return (
    <>
      <Heading title={TIER_TITLES[reveal.tier]} />
      <div className={`fishing-catch fishing-box-card is-${reveal.tier}`}>
        <span className="fishing-toy-emoji" aria-hidden="true" style={{ background: reveal.color }}>
          {reveal.emoji}
        </span>
        <strong>{reveal.name}</strong>
        <span className="fishing-rarity rare">{reveal.seriesLabel}</span>
        <span className={`fishing-box-tier is-${reveal.tier}`}>{TIER_TAGS[reveal.tier]}</span>
        {reveal.line && <p className="fishing-note">{reveal.line}</p>}
        {mine && (
          <em className={mine.isNew ? 'fishing-badge new' : 'fishing-badge'}>
            {mine.isNew
              ? reveal.tier === 'empty'
                ? '新彩蛋 · 已放进图鉴「盲盒」'
                : `新玩具！已放进图鉴「盲盒」（${mine.toys[0]}/${mine.toys[1]}）`
              : `又开到一个 · ×${mine.count}`}
          </em>
        )}
        <button
          type="button"
          className="fishing-cancel fishing-book-link"
          onClick={() => useGameStore.getState().setFishBookOpen(true, reveal.id)}
        >
          📖 打开图鉴
        </button>
      </div>
      {fishing.boxReady ? (
        <button type="button" className="fishing-action" onClick={onOpenBox}>
          🎁 再开一只 <kbd>{keys.action}</kbd>
        </button>
      ) : fishing.spotLabel ? (
        <button type="button" className="fishing-action" onClick={onPress}>
          抛竿 <kbd>{keys.action}</kbd>
        </button>
      ) : null}
      <small className="fishing-hint">开船离开即可继续航行。</small>
    </>
  )
}
