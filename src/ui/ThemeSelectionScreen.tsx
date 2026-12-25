import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'

import type { PlayerProfile } from '../profile'
import type { SaveSlotSummary } from '../save'
import type { ThemeCatalogEntry } from '../themes/themeCatalog'
import { groupThemeEntries, pickNextUnlock } from '../themes/themeGroups'
import {
  describeThemeUnlock,
  evaluateThemeUnlock,
  formatThemeUnlockProgress,
  type ThemeUnlockStats,
} from '../themes/themeUnlock'
import { whenIdle } from './whenIdle'
import { getThemeCover } from './themeCovers'

interface ThemeSelectionScreenProps {
  entries: readonly ThemeCatalogEntry[]
  profile: PlayerProfile
  accountMenu?: ReactNode
  saveSlots: Readonly<Record<string, readonly SaveSlotSummary[] | undefined>>
  onContinue: (themeId: string, slotId: string) => void
  onNew: (themeId: string) => void
  onRename: (themeId: string, slotId: string, name: string) => Promise<void>
  onDelete: (themeId: string, slotId: string) => void
  onResolveConflict: (themeId: string, slotId: string, choice: 'local' | 'cloud' | 'both') => void
  onCopy: (themeId: string, slotId: string) => void
  onManualSync?: () => void
  manualSyncing?: boolean
  /** 正在后台查云端有没有更新：书架照常可用，只在没有本机档案时说明一句。 */
  cloudChecking?: boolean
  /** 玩家多半要进这个主题（继续的那座、点开的那座）：可以提前取代码了。 */
  onThemeLikely?: (themeId: string) => void
  /** 一进来就打开这个主题的档案页（刷新重试后接着上次）。 */
  initialOpenThemeId?: string
  /** 未解锁卡片上的进度由它算。缺省按"一无所有"渲染，卡片仍然显示正确的条件文案。 */
  unlockStats?: ThemeUnlockStats
}

const EMPTY_UNLOCK_STATS: ThemeUnlockStats = { bestParkCoins: 0, themesVisited: 0 }

/** 首次进入时推荐的第一座岛：安静、好上手，也是登录页的背景。 */
const STARTER_THEME_ID = 'coral-cove'

function greeting(now = new Date()): string {
  const hour = now.getHours()
  if (hour < 5) return '夜深了，小岛主'
  if (hour < 11) return '早上好，小岛主'
  if (hour < 14) return '中午好，小岛主'
  if (hour < 18) return '下午好，小岛主'
  return '晚上好，小岛主'
}

function playableSlots(slots: readonly SaveSlotSummary[] | undefined): SaveSlotSummary[] {
  return [...(slots ?? [])]
    .filter((slot) => (slot.save || slot.hasPayload) && !slot.error)
    .sort((left, right) => getLastPlayedAt(right) - getLastPlayedAt(left))
}

export function ThemeSelectionScreen({
  entries,
  profile,
  accountMenu,
  saveSlots,
  onContinue,
  onNew,
  onRename,
  onDelete,
  onResolveConflict,
  onCopy,
  onManualSync,
  manualSyncing,
  cloudChecking = false,
  onThemeLikely,
  initialOpenThemeId,
  unlockStats = EMPTY_UNLOCK_STATS,
}: ThemeSelectionScreenProps) {
  const unlockedEntries = entries.filter(
    (entry) => entry.availability === 'playable' && profile.unlockedThemeIds.includes(entry.id),
  )
  // 未解锁 = 目录里没进"已解锁"那一列的全部条目：既包含还没开发的主题（`planned`），
  // 也包含条件尚未达成的可玩主题。副标题与进度都由 `unlock` 条件推导，UI 里没有手写的承诺文案。
  const lockedEntries = entries.filter((entry) => !unlockedEntries.includes(entry))
  const unlockedIds = new Set(unlockedEntries.map((entry) => entry.id as string))
  const groups = useMemo(() => groupThemeEntries(entries), [entries])
  const nextUnlock = pickNextUnlock(lockedEntries)
  const visited = new Set(profile.passportStamps)

  const [openThemeId, setOpenThemeId] = useState<string | null>(initialOpenThemeId ?? null)
  const [passportOpen, setPassportOpen] = useState(false)
  const [renameTarget, setRenameTarget] = useState<{
    themeId: string
    slotId: string
    name: string
  } | null>(null)

  // 「继续」：所有已解锁世界里，最近玩过的那个存档。没有任何存档就是新用户。
  const continueTarget = unlockedEntries
    .map((entry) => ({ entry, slot: playableSlots(saveSlots[entry.id])[0] }))
    .filter((item): item is { entry: ThemeCatalogEntry; slot: SaveSlotSummary } =>
      Boolean(item.slot),
    )
    .sort((a, b) => getLastPlayedAt(b.slot) - getLastPlayedAt(a.slot))[0]
  const starter =
    unlockedEntries.find((entry) => entry.id === STARTER_THEME_ID) ?? unlockedEntries[0]

  const openTheme = openThemeId ? entries.find((entry) => entry.id === openThemeId) : undefined

  useEffect(() => {
    if (!openThemeId && !passportOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || renameTarget) return
      setOpenThemeId(null)
      setPassportOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openThemeId, passportOpen, renameTarget])

  // 抽屉打开后等开场动画走完再取，避免解析代码时动画掉帧。
  const likelyThemeId = openThemeId ?? (continueTarget?.entry ?? starter)?.id
  useEffect(() => {
    if (!likelyThemeId || !onThemeLikely) return
    return whenIdle(() => onThemeLikely(likelyThemeId), 600)
  }, [likelyThemeId, onThemeLikely])

  if (!starter) return null
  // 抽屉/护照弹层打开时，背后的页面整体 inert：键盘焦点和读屏都不会漏到弹层后面。
  const dialogOpen = Boolean(openTheme) || passportOpen
  const heroEntry = continueTarget?.entry ?? starter
  const heroCover = getThemeCover(heroEntry.id)

  return (
    <main className="home-shell">
      <header className="home-top" inert={dialogOpen} aria-hidden={dialogOpen || undefined}>
        <div className="home-brand" aria-label="奇境乐园">
          <span className="home-brand-mark" aria-hidden="true">
            奇
          </span>
          <div>
            <strong>奇境乐园</strong>
            <small>口袋里的治愈小世界</small>
          </div>
        </div>
        <div className="home-top-actions">
          <button
            type="button"
            className="home-passport-chip"
            onClick={() => setPassportOpen(true)}
            aria-label={`奇境护照，已到访 ${profile.passportStamps.length} / ${entries.length}`}
          >
            <span aria-hidden="true">✦</span>
            护照 <b>{profile.passportStamps.length}</b> / {entries.length}
          </button>
          {onManualSync && (
            <button
              type="button"
              className="home-sync"
              onClick={onManualSync}
              disabled={manualSyncing}
              title="立即同步云端档案"
            >
              <i aria-hidden="true" />
              {manualSyncing ? '同步中…' : '已同步'}
            </button>
          )}
          {accountMenu && <div className="home-account workbench-account">{accountMenu}</div>}
        </div>
      </header>

      <div className="home-scroll" inert={dialogOpen} aria-hidden={dialogOpen || undefined}>
        <section
          className="home-hero"
          aria-label={continueTarget ? '继续上次游玩' : '开始你的第一座岛'}
        >
          {heroCover && <img className="home-hero-cover" src={heroCover} alt="" />}
          <div className="home-hero-body">
            <p className="home-hero-eyebrow">
              {greeting()} ·{' '}
              {continueTarget
                ? `继续上次 · ${formatRecentTime(continueTarget.slot.save?.savedAt ?? continueTarget.slot.summary?.savedAt ?? continueTarget.slot.updatedAt)}`
                : '欢迎来到奇境乐园'}
            </p>
            <h1>{continueTarget ? heroEntry.title : '开始你的第一座岛'}</h1>
            <p className="home-hero-desc">
              {continueTarget
                ? `${continueTarget.slot.name} · ${(continueTarget.slot.save?.resources.coins ?? continueTarget.slot.summary?.coins)?.toLocaleString('zh-CN') ?? '—'} 金币`
                : `${starter.title}：${starter.description}`}
            </p>
            {cloudChecking && !continueTarget && (
              <p className="home-hero-desc" role="status">
                正在看看云端有没有你的乐园…
              </p>
            )}
            <div className="home-hero-actions">
              {continueTarget ? (
                <>
                  <button
                    type="button"
                    className="home-cta"
                    onClick={() => onContinue(heroEntry.id, continueTarget.slot.id)}
                  >
                    继续上次游玩 →
                  </button>
                  <button
                    type="button"
                    className="home-ghost"
                    onClick={() => setOpenThemeId(heroEntry.id)}
                  >
                    管理档案
                  </button>
                </>
              ) : (
                <button type="button" className="home-cta" onClick={() => onNew(starter.id)}>
                  登岛开始 →
                </button>
              )}
            </div>
          </div>
        </section>

        {groups.map((group) => (
          <section className="home-shelf" key={group.id} aria-labelledby={`shelf-${group.id}`}>
            <h2 id={`shelf-${group.id}`}>
              {group.title}
              <small>{group.subtitle}</small>
            </h2>
            <div className="home-grid">
              {group.entries.map((entry) =>
                unlockedIds.has(entry.id) ? (
                  <WorldCard
                    key={entry.id}
                    entry={entry}
                    visited={visited.has(entry.id)}
                    slotCount={saveSlots[entry.id]?.length ?? 0}
                    onOpen={() => setOpenThemeId(entry.id)}
                  />
                ) : (
                  <FogCard
                    key={entry.id}
                    entry={entry}
                    stats={unlockStats}
                    isNext={nextUnlock?.id === entry.id}
                  />
                ),
              )}
            </div>
          </section>
        ))}
        <p className="home-foot">每座岛都有独立的档案：设施、道路、金币与任务进度各自保存。</p>
      </div>

      {openTheme && (
        <WorldDrawer
          entry={openTheme}
          slots={[...(saveSlots[openTheme.id] ?? [])].sort(
            (left, right) => getLastPlayedAt(right) - getLastPlayedAt(left),
          )}
          onClose={() => setOpenThemeId(null)}
          onNew={() => onNew(openTheme.id)}
          onContinue={(slotId) => onContinue(openTheme.id, slotId)}
          onRename={(slot) =>
            setRenameTarget({ themeId: openTheme.id, slotId: slot.id, name: slot.name })
          }
          onDelete={(slotId) => onDelete(openTheme.id, slotId)}
          onCopy={(slotId) => onCopy(openTheme.id, slotId)}
          onResolveConflict={(slotId, choice) => onResolveConflict(openTheme.id, slotId, choice)}
        />
      )}

      {passportOpen && (
        <PassportDialog
          groups={groups}
          visited={visited}
          unlockedIds={unlockedIds}
          badgeCount={profile.badges.length}
          onClose={() => setPassportOpen(false)}
        />
      )}

      {renameTarget && (
        <RenameParkDialog
          key={renameTarget.slotId}
          initialName={renameTarget.name}
          onClose={() => setRenameTarget(null)}
          onSave={async (name) => {
            await onRename(renameTarget.themeId, renameTarget.slotId, name)
            setRenameTarget(null)
          }}
        />
      )}
    </main>
  )
}

function WorldCard({
  entry,
  visited,
  slotCount,
  onOpen,
}: {
  entry: ThemeCatalogEntry
  visited: boolean
  slotCount: number
  onOpen: () => void
}) {
  const cover = getThemeCover(entry.id)
  return (
    <button
      type="button"
      className={`world-card home-theme-${entry.id}`}
      onClick={onOpen}
      aria-label={`${entry.title}，${slotCount} 个档案${visited ? '，已到访' : ''}`}
    >
      {cover && <img className="world-cover" src={cover} alt="" loading="lazy" decoding="async" />}
      {visited && (
        <span className="world-stamp" aria-hidden="true">
          已到访
        </span>
      )}
      <span className="world-meta">
        <strong>{entry.title}</strong>
        <small>
          {entry.cityName !== entry.title ? `${entry.cityName} · ` : ''}
          {slotCount > 0 ? `${slotCount} 个档案` : '尚未登岛'}
        </small>
      </span>
    </button>
  )
}

/** 「雾中的岛」：未解锁世界留在原位，雾化的封面 + 进度环 + 一句由条件推导的话。 */
function FogCard({
  entry,
  stats,
  isNext,
}: {
  entry: ThemeCatalogEntry
  stats: ThemeUnlockStats
  isNext: boolean
}) {
  const cover = getThemeCover(entry.id)
  const progress = evaluateThemeUnlock(entry.unlock, stats)
  const ratio = progress.target > 0 ? Math.min(1, progress.current / progress.target) : 0
  const progressText = formatThemeUnlockProgress(entry.unlock, stats)
  return (
    <div
      className={`world-card is-fog${isNext ? ' is-next' : ''}`}
      role="group"
      aria-label={`${entry.title}，尚未解锁。${describeThemeUnlock(entry.unlock)}`}
    >
      {cover && <img className="world-cover" src={cover} alt="" loading="lazy" decoding="async" />}
      <span className="world-fog" aria-hidden="true" />
      {isNext && <span className="world-next">下一座</span>}
      <span
        className="world-ring"
        style={{ ['--ratio' as string]: `${Math.round(ratio * 100)}%` }}
        aria-hidden="true"
      >
        <b>{Math.round(ratio * 100)}%</b>
      </span>
      <span className="world-meta">
        <strong>{entry.title}</strong>
        <small>{describeThemeUnlock(entry.unlock)}</small>
        {progressText && <small className="world-progress">{progressText}</small>}
      </span>
    </div>
  )
}

function WorldDrawer({
  entry,
  slots,
  onClose,
  onNew,
  onContinue,
  onRename,
  onDelete,
  onCopy,
  onResolveConflict,
}: {
  entry: ThemeCatalogEntry
  slots: SaveSlotSummary[]
  onClose: () => void
  onNew: () => void
  onContinue: (slotId: string) => void
  onRename: (slot: SaveSlotSummary) => void
  onDelete: (slotId: string) => void
  onCopy: (slotId: string) => void
  onResolveConflict: (slotId: string, choice: 'local' | 'cloud' | 'both') => void
}) {
  const cover = getThemeCover(entry.id)
  const recentSlot = slots.find((slot) => (slot.save || slot.hasPayload) && !slot.error)
  return (
    <div className="home-drawer-backdrop" onClick={onClose}>
      <aside
        className="home-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`${entry.title}档案`}
        onClick={(event) => event.stopPropagation()}
      >
        <div
          className="home-drawer-cover"
          style={cover ? { backgroundImage: `url(${cover})` } : undefined}
        >
          <button type="button" className="home-drawer-close" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </div>
        <div className="home-drawer-body">
          <p className="home-hero-eyebrow">{entry.cityName}</p>
          <h2>{entry.title}</h2>
          <p className="home-drawer-desc">{entry.description}</p>
          <div className="home-hero-actions">
            {recentSlot ? (
              <>
                <button
                  type="button"
                  className="home-cta"
                  onClick={() => onContinue(recentSlot.id)}
                >
                  继续上次游玩 →
                </button>
                <button type="button" className="home-ghost" onClick={onNew}>
                  ＋ 新建档案
                </button>
              </>
            ) : (
              <button type="button" className="home-cta" onClick={onNew}>
                ＋ 新建档案 · 登岛 →
              </button>
            )}
          </div>

          {slots.length > 0 && (
            <section className="archive-section" aria-labelledby="archive-title">
              <div className="archive-heading">
                <div>
                  <h2 id="archive-title">
                    乐园档案 <span>{slots.length}</span>
                  </h2>
                  <p>选择一个档案，继续经营这座岛。</p>
                </div>
              </div>
              <div className="archive-table" role="table" aria-label={`${entry.title}档案`}>
                <div className="archive-row archive-table-head" role="row">
                  <span role="columnheader">档案名称</span>
                  <span role="columnheader">金币</span>
                  <span role="columnheader">最后游玩</span>
                  <span role="columnheader">同步</span>
                  <span aria-hidden="true" />
                </div>
                {slots.map((slot, index) => (
                  <SaveSlotRow
                    key={slot.id}
                    slot={slot}
                    isRecent={index === 0}
                    onContinue={() => onContinue(slot.id)}
                    onRename={() => onRename(slot)}
                    onDelete={() => onDelete(slot.id)}
                    onCopy={() => onCopy(slot.id)}
                    onResolveConflict={(choice) => onResolveConflict(slot.id, choice)}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      </aside>
    </div>
  )
}

/** 奇境护照：顶部是护照封面，下面按分类把到访过的世界当照片贴进手账，右下角盖邮戳。 */
function PassportDialog({
  groups,
  visited,
  unlockedIds,
  badgeCount,
  onClose,
}: {
  groups: ReturnType<typeof groupThemeEntries>
  visited: ReadonlySet<string>
  unlockedIds: ReadonlySet<string>
  badgeCount: number
  onClose: () => void
}) {
  const total = groups.reduce((sum, group) => sum + group.entries.length, 0)
  return (
    <div className="home-drawer-backdrop is-center" onClick={onClose}>
      <section
        className="passport-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="奇境护照"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="passport-bar">
          <h2>奇境护照</h2>
          <button
            type="button"
            className="home-drawer-close is-plain"
            onClick={onClose}
            aria-label="关闭"
          >
            ✕
          </button>
        </header>
        <div className="passport-pages">
          <div className="passport-hero">
            <div className="passport-booklet" aria-hidden="true">
              <b>奇境护照</b>
              <i>WONDER PASSPORT</i>
              <span className="passport-booklet-ring">
                <em>
                  {visited.size} / {total}
                </em>
                <small>世界</small>
              </span>
            </div>
            <p className="passport-sum">
              邮票 <b>{visited.size}</b> / {total}
              <br />
              徽章 <b>{badgeCount}</b>
            </p>
          </div>
          {groups.map((group) => (
            <div key={group.id} className="passport-group">
              <h3>{group.title}</h3>
              <ul>
                {group.entries.map((entry, index) => {
                  const stamped = visited.has(entry.id)
                  const open = unlockedIds.has(entry.id)
                  const cover = getThemeCover(entry.id)
                  return (
                    <li
                      key={entry.id}
                      className={stamped ? 'is-stamped' : open ? 'is-open' : 'is-blank'}
                      style={
                        { '--tilt': `${[-1.6, 1.2, -0.8, 1.8][index % 4]}deg` } as CSSProperties
                      }
                    >
                      {open ? (
                        <>
                          <span className="passport-tape" aria-hidden="true" />
                          <span
                            className="passport-photo"
                            style={cover ? { backgroundImage: `url(${cover})` } : undefined}
                            aria-hidden="true"
                          />
                          <strong>{entry.cityName}</strong>
                          <small>{stamped ? '已盖章' : '可以出发'}</small>
                          {stamped && (
                            <span className="passport-seal" aria-hidden="true">
                              已到访
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          <strong>{entry.cityName}</strong>
                          <small>空白邮票 · 尚未解锁</small>
                        </>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

interface SaveSlotRowProps {
  slot: SaveSlotSummary
  isRecent: boolean
  onContinue: () => void
  onRename: () => void
  onDelete: () => void
  onCopy: () => void
  onResolveConflict: (choice: 'local' | 'cloud' | 'both') => void
}

function SaveSlotRow({
  slot,
  isRecent,
  onContinue,
  onRename,
  onDelete,
  onCopy,
  onResolveConflict,
}: SaveSlotRowProps) {
  const canContinue =
    Boolean(slot.save || slot.hasPayload) && !slot.error && slot.syncState !== 'conflict'
  return (
    <div className="archive-row archive-data-row" role="row">
      <div className="archive-name" role="cell">
        <strong>{slot.name}</strong>
        {isRecent && <span className="recent-badge">上次</span>}
        {slot.error && <small className="theme-save-error">{slot.error}</small>}
      </div>
      <span role="cell">
        {(slot.save?.resources.coins ?? slot.summary?.coins)?.toLocaleString('zh-CN') ?? '—'}
      </span>
      <span className="archive-muted" role="cell">
        {slot.save || slot.summary
          ? formatRecentTime(slot.save?.savedAt ?? slot.summary!.savedAt)
          : '尚未保存进度'}
      </span>
      <span className={`sync-label sync-label-${slot.syncState}`} role="cell">
        {getSyncStateLabel(slot.syncState)}
      </span>
      <div className="archive-actions" role="cell">
        <button
          type="button"
          className={`button button-sm ${isRecent ? 'button-primary' : 'button-outline'}`}
          disabled={!canContinue}
          onClick={onContinue}
        >
          {isRecent ? '继续' : '进入'}
        </button>
        <details className="save-slot-more">
          <summary aria-label={`乐园操作：${slot.name}`} title="乐园操作">
            •••
          </summary>
          {/* 书架不再因刷新而重建，选完一项要自己把菜单收起来。 */}
          <div
            className="save-slot-menu"
            onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}
          >
            <button type="button" onClick={onRename}>
              重命名
            </button>
            <button type="button" onClick={onCopy} disabled={!canContinue}>
              复制乐园
            </button>
            <button type="button" className="save-slot-delete-action" onClick={onDelete}>
              删除乐园
            </button>
          </div>
        </details>
      </div>
      {slot.syncState === 'conflict' && (
        <div className="save-conflict-actions">
          <span>检测到存档冲突：</span>
          <button type="button" onClick={() => onResolveConflict('local')}>
            保留本机
          </button>
          <button type="button" onClick={() => onResolveConflict('cloud')}>
            使用云端
          </button>
          <button type="button" onClick={() => onResolveConflict('both')}>
            两者都保留
          </button>
        </div>
      )}
    </div>
  )
}

function RenameParkDialog({
  initialName,
  onClose,
  onSave,
}: {
  initialName: string
  onClose: () => void
  onSave: (name: string) => Promise<void>
}) {
  const [name, setName] = useState(initialName)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName) {
      setError('请输入乐园名称。')
      return
    }
    if (trimmedName.length > 80) {
      setError('乐园名称不能超过 80 个字符。')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await onSave(trimmedName)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '无法重命名乐园。')
      setSaving(false)
    }
  }

  return (
    <div className="rename-dialog-backdrop">
      <form
        className="rename-dialog"
        aria-labelledby="rename-dialog-title"
        aria-modal="true"
        role="dialog"
        onSubmit={submit}
      >
        <div className="rename-dialog-heading">
          <div>
            <span>乐园档案</span>
            <h2 id="rename-dialog-title">重命名乐园</h2>
          </div>
          <button type="button" aria-label="关闭重命名窗口" disabled={saving} onClick={onClose}>
            ×
          </button>
        </div>
        <label>
          乐园名称
          <input
            autoFocus
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        {error && <p className="rename-dialog-error">{error}</p>}
        <div className="rename-dialog-actions">
          <button type="button" disabled={saving} onClick={onClose}>
            取消
          </button>
          <button type="submit" className="button button-primary" disabled={saving}>
            {saving ? '正在保存…' : '保存名称'}
          </button>
        </div>
      </form>
    </div>
  )
}

function getSyncStateLabel(state: SaveSlotSummary['syncState']): string {
  switch (state) {
    case 'synced':
      return '● 已同步'
    case 'syncing':
      return '◌ 同步中'
    case 'pending-delete':
      return '◌ 待删除'
    case 'conflict':
      return '! 存档冲突'
    case 'error':
      return '! 同步失败'
    default:
      return '● 仅本机'
  }
}

function getLastPlayedAt(slot: SaveSlotSummary): number {
  const timestamp = Date.parse(slot.save?.savedAt ?? slot.summary?.savedAt ?? slot.updatedAt)
  return Number.isNaN(timestamp) ? 0 : timestamp
}

function formatRecentTime(value: string, now = new Date()): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '时间未知'
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const daysAgo = Math.round((startOfToday.getTime() - startOfDate.getTime()) / 86_400_000)
  const time = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  if (daysAgo === 0) return `今天 ${time}`
  if (daysAgo === 1) return `昨天 ${time}`
  return date.toLocaleDateString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  })
}
