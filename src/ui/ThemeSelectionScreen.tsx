import type { PlayerProfile } from '../profile'
import type { GameSave } from '../save'
import type { ThemeCatalogEntry } from '../themes/themeCatalog'

export interface ThemeSaveStatus {
  save: GameSave | null
  error?: string
}

interface ThemeSelectionScreenProps {
  entries: readonly ThemeCatalogEntry[]
  profile: PlayerProfile
  saveStatuses: Readonly<Record<string, ThemeSaveStatus | undefined>>
  confirmingRebuildThemeId: string | null
  onContinue: (themeId: string) => void
  onNew: (themeId: string) => void
  onRequestRebuild: (themeId: string) => void
  onCancelRebuild: () => void
}

export function ThemeSelectionScreen({
  entries,
  profile,
  saveStatuses,
  confirmingRebuildThemeId,
  onContinue,
  onNew,
  onRequestRebuild,
  onCancelRebuild,
}: ThemeSelectionScreenProps) {
  return (
    <main className="theme-selection-shell">
      <header className="theme-selection-heading">
        <span className="panel-label">世界主题护照</span>
        <h1>选择你要经营的主题乐园</h1>
        <p>每个主题独立保存金币、道路、设施和任务；旅行护照只记录主题解锁与徽章。</p>
        <div className="passport-summary" aria-label="旅行护照摘要">
          <span>📕 已到访 {profile.passportStamps.length} 个主题</span>
          <span>🎖️ 徽章 {profile.badges.length}</span>
        </div>
      </header>

      <section className="theme-card-grid" aria-label="主题乐园列表">
        {entries.map((entry) => {
          const status = saveStatuses[entry.id]
          const save = status?.save ?? null
          const playable = entry.availability === 'playable'
          const unlocked = profile.unlockedThemeIds.includes(entry.id)
          const confirming = confirmingRebuildThemeId === entry.id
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
                {status?.error ? (
                  <small className="theme-save-error">{status.error}</small>
                ) : save ? (
                  <small>
                    已保存 · 🪙 {save.resources.coins} ·{' '}
                    {new Date(save.savedAt).toLocaleDateString('zh-CN')}
                  </small>
                ) : (
                  <small>{playable ? '还没有建立乐园' : '主题场景正在建设中'}</small>
                )}
              </div>
              <div className="theme-card-actions">
                {!playable || !unlocked ? (
                  <button type="button" disabled>
                    {entry.availability === 'planned' ? 'M5-31 开放' : '尚未解锁'}
                  </button>
                ) : save ? (
                  <>
                    <button
                      type="button"
                      className="theme-primary-action"
                      onClick={() => onContinue(entry.id)}
                    >
                      继续乐园
                    </button>
                    {confirming ? (
                      <>
                        <button
                          type="button"
                          className="theme-danger-action"
                          onClick={() => onNew(entry.id)}
                        >
                          确认重建
                        </button>
                        <button type="button" onClick={onCancelRebuild}>
                          取消
                        </button>
                      </>
                    ) : (
                      <button type="button" onClick={() => onRequestRebuild(entry.id)}>
                        重建乐园
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    className="theme-primary-action"
                    onClick={() => onNew(entry.id)}
                  >
                    新建乐园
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
