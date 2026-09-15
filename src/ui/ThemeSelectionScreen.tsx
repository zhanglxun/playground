import { useState, type ReactNode } from 'react'

import type { PlayerProfile } from '../profile'
import type { SaveSlotSummary } from '../save'
import type { ThemeCatalogEntry } from '../themes/themeCatalog'
import {
  describeThemeUnlock,
  formatThemeUnlockProgress,
  type ThemeUnlockStats,
} from '../themes/themeUnlock'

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
  onEnterScenic?: () => void
  /** 未解锁卡片上的进度由它算。缺省按"一无所有"渲染，卡片仍然显示正确的条件文案。 */
  unlockStats?: ThemeUnlockStats
}

const EMPTY_UNLOCK_STATS: ThemeUnlockStats = { bestParkCoins: 0, themesVisited: 0 }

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
  onEnterScenic,
  unlockStats = EMPTY_UNLOCK_STATS,
}: ThemeSelectionScreenProps) {
  const unlockedEntries = entries.filter(
    (entry) => entry.availability === 'playable' && profile.unlockedThemeIds.includes(entry.id),
  )
  // 未解锁 = 目录里没进"已解锁"那一列的全部条目。既包含还没开发的主题（`planned`），
  // 也包含将来上线后条件尚未达成的可玩主题——两者在这张列表里没有区别，玩家只关心
  // "还差什么"。副标题与进度都由 `unlock` 条件推导，UI 里不再有手写的承诺文案。
  const lockedEntries = entries.filter((entry) => !unlockedEntries.includes(entry))
  const defaultThemeId =
    (profile.lastPlayedThemeId &&
    unlockedEntries.some((entry) => entry.id === profile.lastPlayedThemeId)
      ? profile.lastPlayedThemeId
      : unlockedEntries[0]?.id) ?? entries[0]?.id
  const [selectedThemeId, setSelectedThemeId] = useState(defaultThemeId)
  const [renameTarget, setRenameTarget] = useState<{
    themeId: string
    slotId: string
    name: string
  } | null>(null)

  const selectedTheme =
    unlockedEntries.find((entry) => entry.id === selectedThemeId) ??
    unlockedEntries[0] ??
    entries[0]
  const selectedThemeKey = selectedTheme?.id ?? ''
  const slots = [...(saveSlots[selectedThemeKey] ?? [])].sort(
    (left, right) => getLastPlayedAt(right) - getLastPlayedAt(left),
  )
  const recentSlot = slots.find((slot) => (slot.save || slot.hasPayload) && !slot.error)

  if (!selectedTheme) return null

  return (
    <main className="theme-selection-shell">
      <div className="theme-workbench">
        <header className="workbench-topbar">
          <div className="workbench-brand" aria-label="世界主题护照">
            <span className="workbench-brand-mark" aria-hidden="true" />
            <strong>世界主题护照</strong>
          </div>
          <div className="workbench-topbar-status">
            <span>
              {/* 分母取目录条目数。原先写死 12，而目录里只有 8 个主题——和未解锁卡片
                  当初那两句手写文案是同一类问题：一个不跟着数据走的数字。 */}
              已到访 <b>{profile.passportStamps.length}</b> / {entries.length}
            </span>
            <span>
              徽章 <b>{profile.badges.length}</b>
            </span>
            {onManualSync && (
              <button
                type="button"
                className="sync-status"
                onClick={onManualSync}
                disabled={manualSyncing}
              >
                <i aria-hidden="true" />
                {manualSyncing ? '同步中…' : '已同步'}
              </button>
            )}
            {accountMenu && <div className="workbench-account">{accountMenu}</div>}
          </div>
        </header>

        <div className="workbench-body">
          <aside className="theme-sidebar" aria-label="主题导航">
            <label className="theme-search">
              <span aria-hidden="true">⌕</span>
              <input type="search" placeholder="搜索主题或档案" disabled />
            </label>

            <SidebarSection title={`已解锁 ${unlockedEntries.length}`}>
              {unlockedEntries.map((entry) => (
                <button
                  type="button"
                  className={`theme-nav-item home-theme-${entry.id} ${entry.id === selectedTheme.id ? 'is-selected' : ''}`}
                  aria-current={entry.id === selectedTheme.id ? 'page' : undefined}
                  key={entry.id}
                  onClick={() => setSelectedThemeId(entry.id)}
                >
                  <ThemeThumbnail entry={entry} />
                  <span className="theme-nav-copy">
                    <strong>{entry.title}</strong>
                    <small>
                      {entry.cityName} · {saveSlots[entry.id]?.length ?? 0} 档案
                    </small>
                  </span>
                  <i className="theme-nav-online" aria-label="可进入" />
                </button>
              ))}
            </SidebarSection>

            {onEnterScenic && (
              <SidebarSection title="观赏与驾驶">
                <button type="button" className="theme-nav-item" onClick={onEnterScenic}>
                  <span className="locked-theme-icon" aria-hidden="true">
                    🏝️
                  </span>
                  <span className="theme-nav-copy">
                    <strong>珊瑚秘湾</strong>
                    <small>直接进入 · 不创建经营档案</small>
                  </span>
                  <i className="theme-nav-online" aria-label="可进入" />
                </button>
              </SidebarSection>
            )}

            <SidebarSection
              title={`未解锁 ${lockedEntries.length}`}
              className="locked-theme-section"
            >
              {lockedEntries.map((entry) => {
                const progress = formatThemeUnlockProgress(entry.unlock, unlockStats)
                return (
                  <div
                    className="theme-nav-item is-locked"
                    key={entry.id}
                    aria-label={`${entry.title}，尚未解锁`}
                  >
                    <span className="locked-theme-icon" aria-hidden="true">
                      {entry.icon}
                    </span>
                    <span className="theme-nav-copy">
                      <strong>{entry.title}</strong>
                      <small>{describeThemeUnlock(entry.unlock)}</small>
                      {progress && <small className="locked-theme-progress">{progress}</small>}
                    </span>
                  </div>
                )
              })}
            </SidebarSection>
          </aside>

          <section className="theme-dashboard" aria-label={`${selectedTheme.title}概览`}>
            <section className={`theme-hero home-theme-${selectedTheme.id}`}>
              <ThemeHeroArtwork entry={selectedTheme} />
              <div className="theme-hero-content">
                <div>
                  <p className="theme-hero-eyebrow">{selectedTheme.cityName} · THEME PARK</p>
                  <h1>{selectedTheme.title}</h1>
                  <p className="theme-hero-description">
                    {selectedTheme.description} 每个档案独立保存设施、道路、金币与任务进度。
                  </p>
                </div>
                <div className="theme-hero-actions">
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => onNew(selectedTheme.id)}
                  >
                    ＋ 新建档案
                  </button>
                  <button
                    type="button"
                    className="button button-hero-primary"
                    disabled={!recentSlot}
                    onClick={() => recentSlot && onContinue(selectedTheme.id, recentSlot.id)}
                  >
                    {recentSlot ? '继续上次游玩 →' : '新建后开始 →'}
                  </button>
                </div>
              </div>
            </section>

            <section className="archive-section" aria-labelledby="archive-title">
              <div className="archive-heading">
                <div>
                  <h2 id="archive-title">
                    乐园档案 <span>{slots.length}</span>
                  </h2>
                  <p>选择一个档案，继续经营你的主题乐园。</p>
                </div>
                <span className="sort-control">
                  按最后游玩排序 <b>⌄</b>
                </span>
              </div>
              {slots.length === 0 ? (
                <div className="archive-empty">
                  <strong>这里还没有乐园档案</strong>
                  <span>新建一个档案，开始经营 {selectedTheme.title}。</span>
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={() => onNew(selectedTheme.id)}
                  >
                    ＋ 新建档案
                  </button>
                </div>
              ) : (
                <div
                  className="archive-table"
                  role="table"
                  aria-label={`${selectedTheme.title}档案`}
                >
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
                      onContinue={() => onContinue(selectedTheme.id, slot.id)}
                      onRename={() =>
                        setRenameTarget({
                          themeId: selectedTheme.id,
                          slotId: slot.id,
                          name: slot.name,
                        })
                      }
                      onDelete={() => onDelete(selectedTheme.id, slot.id)}
                      onCopy={() => onCopy(selectedTheme.id, slot.id)}
                      onResolveConflict={(choice) =>
                        onResolveConflict(selectedTheme.id, slot.id, choice)
                      }
                    />
                  ))}
                </div>
              )}
            </section>
          </section>
        </div>
      </div>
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

function SidebarSection({
  title,
  className,
  children,
}: {
  title: string
  className?: string
  children: ReactNode
}) {
  return (
    <section className={`theme-sidebar-section ${className ?? ''}`}>
      <h2>{title}</h2>
      <div>{children}</div>
    </section>
  )
}

function ThemeThumbnail({ entry }: { entry: ThemeCatalogEntry }) {
  return (
    <span className="theme-thumbnail" aria-hidden="true">
      {entry.icon}
    </span>
  )
}

function ThemeHeroArtwork({ entry }: { entry: ThemeCatalogEntry }) {
  return (
    <div className="theme-hero-artwork" aria-hidden="true">
      <span className="theme-hero-orb" />
      <span className="theme-hero-landmark">{entry.icon}</span>
      <span className="theme-hero-wave" />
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
          <div className="save-slot-menu">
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
