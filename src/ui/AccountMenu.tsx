interface AccountMenuProps {
  email: string | null | undefined
  displayName: string
  isAdmin: boolean
  onOpenAccountSettings: () => void
  onOpenSystemSettings: () => void
  onOpenAdmin: () => void
  onOpenModelGallery: () => void
  onOpenCombatGallery: () => void
  onOpenSceneEditor: () => void
  onSignOut: () => void
}

export function AccountMenu({
  email,
  displayName,
  isAdmin,
  onOpenAccountSettings,
  onOpenSystemSettings,
  onOpenAdmin,
  onOpenModelGallery,
  onOpenCombatGallery,
  onOpenSceneEditor,
  onSignOut,
}: AccountMenuProps) {
  return (
    <section className="cloud-auth-panel" aria-label="当前账号">
      <details>
        <summary className="cloud-account-chip">
          <span className="cloud-account-avatar" aria-hidden="true">
            {displayName.slice(0, 1).toUpperCase()}
          </span>
          <span className="cloud-account-label">
            <strong>{displayName}</strong>
            <small>{email ?? '云同步账号'}</small>
          </span>
          <span className="cloud-account-chevron" aria-hidden="true">
            ▼
          </span>
        </summary>
        <div className="cloud-account-popover">
          <div className="cloud-account-copy cloud-account-summary">
            <span className="cloud-account-avatar" aria-hidden="true">
              {displayName.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <strong>{displayName}</strong>
              <small>{email ?? '云同步账号'}</small>
            </div>
          </div>
          <button type="button" className="cloud-menu-item" onClick={onOpenAccountSettings}>
            <span aria-hidden="true">♙</span> 账号信息
          </button>
          <button type="button" className="cloud-menu-item" onClick={onOpenSystemSettings}>
            <span aria-hidden="true">⚙</span> 系统设置
          </button>
          {isAdmin && (
            <button type="button" className="cloud-menu-item" onClick={onOpenAdmin}>
              <span aria-hidden="true">▦</span> 管理后台
            </button>
          )}
          {isAdmin && (
            <button type="button" className="cloud-menu-item" onClick={onOpenModelGallery}>
              <span aria-hidden="true">🖼</span> 模型画廊
            </button>
          )}
          {isAdmin && (
            <button type="button" className="cloud-menu-item" onClick={onOpenCombatGallery}>
              <span aria-hidden="true">⚔</span> 崖岛海防战斗模型画廊
            </button>
          )}
          {isAdmin && (
            <button type="button" className="cloud-menu-item" onClick={onOpenSceneEditor}>
              <span aria-hidden="true">🗺</span> 场景编辑器
            </button>
          )}
          <button type="button" className="cloud-menu-item cloud-sign-out" onClick={onSignOut}>
            <span aria-hidden="true">⇥</span> 退出登录
          </button>
        </div>
      </details>
    </section>
  )
}
