import type { ReactNode } from 'react'

import type { PlayerProfile } from '../profile'
import type { SaveSlotSummary } from '../save'
import type { ThemeCatalogEntry } from '../themes/themeCatalog'

interface ThemeSelectionScreenProps {
  entries: readonly ThemeCatalogEntry[]
  profile: PlayerProfile
  accountMenu?: ReactNode
  saveSlots: Readonly<Record<string, readonly SaveSlotSummary[] | undefined>>
  confirmingRebuildSlotId: string | null
  onContinue: (themeId: string, slotId: string) => void
  onNew: (themeId: string) => void
  onRename: (themeId: string, slotId: string) => void
  onDelete: (themeId: string, slotId: string) => void
  onResolveConflict: (themeId: string, slotId: string, choice: 'local' | 'cloud' | 'both') => void
  onRequestRebuild: (slotId: string) => void
  onConfirmRebuild: (themeId: string, slotId: string) => void
  onCancelRebuild: () => void
  onManualSync?: () => void
  manualSyncing?: boolean
}

export function ThemeSelectionScreen({
  entries,
  profile,
  accountMenu,
  saveSlots,
  confirmingRebuildSlotId,
  onContinue,
  onNew,
  onRename,
  onDelete,
  onResolveConflict,
  onRequestRebuild,
  onConfirmRebuild,
  onCancelRebuild,
  onManualSync,
  manualSyncing,
}: ThemeSelectionScreenProps) {
  return (
    <main className="theme-selection-shell">
      <header className="theme-selection-heading">
        <span className="panel-label">世界主题护照</span>
        <h1>选择你要经营的主题乐园</h1>
        <p>每座乐园独立保存金币、道路、设施和任务；旅行护照记录主题解锁与徽章。</p>
        <div className="passport-summary" aria-label="旅行护照摘要">
          <span>📕 已到访 {profile.passportStamps.length} 个主题</span>
          <span>🎖️ 徽章 {profile.badges.length}</span>
          {onManualSync && (
            <button
              type="button"
              className="manual-sync-button"
              onClick={onManualSync}
              disabled={manualSyncing}
            >
              {manualSyncing ? '同步中…' : '🔄 手动同步'}
            </button>
          )}
        </div>
        {accountMenu}
      </header>

      <section className="theme-card-grid" aria-label="主题乐园列表">
        {entries.map((entry) => {
          const slots = saveSlots[entry.id] ?? []
          const orderedSlots = [...slots].sort(
            (left, right) => getLastPlayedAt(right) - getLastPlayedAt(left),
          )
          const playable = entry.availability === 'playable'
          const unlocked = profile.unlockedThemeIds.includes(entry.id)
          return (
            <article
              className={`theme-card theme-card-${entry.id}`}
              aria-label={`${entry.cityName}主题`}
              key={entry.id}
            >
              <div className="theme-card-identity">
                <div className="theme-card-visual" aria-hidden="true">
                  {entry.icon}
                </div>
                <div>
                  <span className="theme-city">{entry.cityName}</span>
                  <h2>{entry.title}</h2>
                  <small className="theme-availability">
                    {playable ? (unlocked ? '可以进入' : '尚未解锁') : '主题建设中'}
                  </small>
                </div>
              </div>
              <div className="theme-card-copy">
                <p>{entry.description}</p>
                <small>独立保存设施、道路、金币与任务进度</small>
              </div>
              <div className="theme-card-parks">
                <div className="theme-card-parks-header">
                  <div>
                    <strong>乐园档案</strong>
                    <span>{slots.length}</span>
                  </div>
                  {playable && unlocked && (
                    <button type="button" onClick={() => onNew(entry.id)}>
                      ＋ 新建乐园
                    </button>
                  )}
                </div>
                {!playable || !unlocked ? (
                  <div className="theme-card-unavailable">
                    <span>{playable ? '完成前置主题后开放' : '更多内容正在准备中'}</span>
                    <button type="button" disabled>
                      {entry.availability === 'planned' ? '建设中' : '尚未解锁'}
                    </button>
                  </div>
                ) : slots.length === 0 ? (
                  <div className="theme-card-empty">
                    <span>还没有建立乐园</span>
                    <small>从一个全新的主题乐园开始经营。</small>
                  </div>
                ) : (
                  <ul className="save-slot-list" aria-label={`${entry.cityName}乐园存档`}>
                    {orderedSlots.map((slot, index) => {
                      const confirming = confirmingRebuildSlotId === slot.id
                      return (
                        <li className="save-slot-item" key={slot.id}>
                          <div className="save-slot-summary">
                            <div className="save-slot-title-line">
                              <strong>{slot.name}</strong>
                              <small
                                className={`save-sync-state save-sync-state-${slot.syncState}`}
                                title={slot.lastSyncErrorCode}
                              >
                                {getSyncStateLabel(slot.syncState)}
                              </small>
                            </div>
                            {slot.error ? (
                              <small className="theme-save-error">{slot.error}</small>
                            ) : slot.syncState === 'error' && slot.lastSyncErrorCode ? (
                              <small className="theme-save-error">
                                云同步失败：{slot.lastSyncErrorCode}
                              </small>
                            ) : slot.save ? (
                              <small>
                                🪙 {slot.save.resources.coins} ·{' '}
                                {formatRecentTime(slot.save.savedAt)}
                              </small>
                            ) : (
                              <small>尚未保存进度</small>
                            )}
                          </div>
                          <div className="save-slot-actions">
                            <button
                              type="button"
                              className={index === 0 ? 'theme-primary-action' : undefined}
                              disabled={Boolean(slot.error) || !slot.save}
                              onClick={() => onContinue(entry.id, slot.id)}
                            >
                              继续乐园
                            </button>
                            <details className="save-slot-more">
                              <summary
                                role="button"
                                aria-label={`乐园操作：${slot.name}`}
                                title="乐园操作"
                              >
                                •••
                              </summary>
                              <div className="save-slot-menu">
                                <button type="button" onClick={() => onRename(entry.id, slot.id)}>
                                  重命名
                                </button>
                                {confirming ? (
                                  <>
                                    <small>重建会清除当前经营进度。</small>
                                    <button
                                      type="button"
                                      className="theme-danger-action"
                                      onClick={() => onConfirmRebuild(entry.id, slot.id)}
                                    >
                                      确认重建
                                    </button>
                                    <button type="button" onClick={onCancelRebuild}>
                                      取消
                                    </button>
                                  </>
                                ) : (
                                  <button type="button" onClick={() => onRequestRebuild(slot.id)}>
                                    重建乐园
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="save-slot-delete-action"
                                  onClick={() => onDelete(entry.id, slot.id)}
                                >
                                  删除乐园
                                </button>
                              </div>
                            </details>
                          </div>
                          {slot.syncState === 'conflict' && (
                            <div className="save-conflict-actions" aria-label="存档冲突处理">
                              <span>选择要保留的版本：</span>
                              <button
                                type="button"
                                onClick={() => onResolveConflict(entry.id, slot.id, 'local')}
                              >
                                保留本机
                              </button>
                              <button
                                type="button"
                                onClick={() => onResolveConflict(entry.id, slot.id, 'cloud')}
                              >
                                使用云端
                              </button>
                              <button
                                type="button"
                                onClick={() => onResolveConflict(entry.id, slot.id, 'both')}
                              >
                                两者都保留
                              </button>
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </article>
          )
        })}
      </section>
    </main>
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
  const timestamp = Date.parse(slot.save?.savedAt ?? slot.updatedAt)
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
