import type { ReactNode } from 'react'

import type { PlayerProfile } from '../profile'
import type { SaveSlotSummary } from '../save'
import type { ThemeCatalogEntry } from '../themes/themeCatalog'

interface ThemeSelectionScreenProps {
  entries: readonly ThemeCatalogEntry[]
  profile: PlayerProfile
  authPanel?: ReactNode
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
}

export function ThemeSelectionScreen({
  entries,
  profile,
  authPanel,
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
        </div>
        {authPanel}
      </header>

      <section className="theme-card-grid" aria-label="主题乐园列表">
        {entries.map((entry) => {
          const slots = saveSlots[entry.id] ?? []
          const playable = entry.availability === 'playable'
          const unlocked = profile.unlockedThemeIds.includes(entry.id)
          return (
            <article
              className={`theme-card theme-card-${entry.id}`}
              aria-label={`${entry.cityName}主题`}
              key={entry.id}
            >
              <div className="theme-card-visual" aria-hidden="true">
                {entry.icon}
              </div>
              <div className="theme-card-copy">
                <span className="theme-city">{entry.cityName}</span>
                <h2>{entry.title}</h2>
                <p>{entry.description}</p>
                {!playable ? (
                  <small>主题场景正在建设中</small>
                ) : slots.length === 0 ? (
                  <small>还没有建立乐园</small>
                ) : (
                  <ul className="save-slot-list" aria-label={`${entry.cityName}乐园存档`}>
                    {slots.map((slot) => {
                      const confirming = confirmingRebuildSlotId === slot.id
                      return (
                        <li className="save-slot-item" key={slot.id}>
                          <div className="save-slot-summary">
                            <strong>{slot.name}</strong>
                            {slot.error ? (
                              <small className="theme-save-error">{slot.error}</small>
                            ) : slot.save ? (
                              <small>
                                🪙 {slot.save.resources.coins} ·{' '}
                                {new Date(slot.save.savedAt).toLocaleDateString('zh-CN')}
                              </small>
                            ) : (
                              <small>尚未保存进度</small>
                            )}
                            <small className={`save-sync-state save-sync-state-${slot.syncState}`}>
                              {getSyncStateLabel(slot.syncState)}
                            </small>
                          </div>
                          <div className="save-slot-actions">
                            <button
                              type="button"
                              className="theme-primary-action"
                              disabled={Boolean(slot.error) || !slot.save}
                              onClick={() => onContinue(entry.id, slot.id)}
                            >
                              继续乐园
                            </button>
                            <button type="button" onClick={() => onRename(entry.id, slot.id)}>
                              改名
                            </button>
                            {confirming ? (
                              <>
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
                              删除
                            </button>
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
              <div className="theme-card-actions">
                {!playable || !unlocked ? (
                  <button type="button" disabled>
                    {entry.availability === 'planned' ? '建设中' : '尚未解锁'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="theme-primary-action"
                    onClick={() => onNew(entry.id)}
                  >
                    ＋ 新建乐园
                  </button>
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
      return '☁️ 已同步'
    case 'syncing':
      return '↻ 等待云同步'
    case 'pending-delete':
      return '↻ 待同步删除'
    case 'conflict':
      return '⚠️ 需要选择冲突版本'
    case 'error':
      return '⚠️ 云同步失败'
    default:
      return '仅保存在本机'
  }
}
