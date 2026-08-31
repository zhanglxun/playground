import { useState, type FormEvent } from 'react'

export type AccountSettingsSection = 'account' | 'system'

interface AccountSettingsScreenProps {
  displayName: string
  email: string | null | undefined
  initialSection: AccountSettingsSection
  onBack: () => void
  onUpdatePassword: (password: string, currentPassword: string) => Promise<boolean>
  onUpdateProfile: (displayName: string) => Promise<boolean>
}

export function AccountSettingsScreen({
  displayName,
  email,
  initialSection,
  onBack,
  onUpdatePassword,
  onUpdateProfile,
}: AccountSettingsScreenProps) {
  const [section, setSection] = useState<AccountSettingsSection>(initialSection)
  const [name, setName] = useState(displayName)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const [profileNotice, setProfileNotice] = useState<string | null>(null)
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)

  const saveProfile = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    setProfileNotice(null)
    setProfileError(null)
    setSavingProfile(true)
    const updated = await onUpdateProfile(name)
    setSavingProfile(false)
    if (!updated) {
      setProfileError('资料未保存，请填写显示名称后重试。')
      return
    }
    setProfileNotice('个人资料已保存。')
  }

  const savePassword = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    setPasswordNotice(null)
    setPasswordError(null)
    if (newPassword.length < 8) {
      setPasswordError('新密码至少需要 8 位。')
      return
    }
    if (newPassword !== confirmation) {
      setPasswordError('两次输入的新密码不一致。')
      return
    }
    setSavingPassword(true)
    const updated = await onUpdatePassword(newPassword, currentPassword)
    setSavingPassword(false)
    if (!updated) {
      setPasswordError('密码未更新，请确认当前密码后重试。')
      return
    }
    setCurrentPassword('')
    setNewPassword('')
    setConfirmation('')
    setPasswordNotice('密码已更新。下次登录请使用新密码。')
  }

  return (
    <main className="account-settings-screen">
      <div className="account-settings-shell">
        <header className="account-settings-heading">
          <button type="button" className="account-settings-back" onClick={onBack}>
            ← 返回我的档案
          </button>
          <span>Personal account</span>
          <h1>{section === 'account' ? '账号信息' : '系统设置'}</h1>
          <p>
            {section === 'account'
              ? '管理当前登录账号的基本资料和登录密码。密码由 Supabase Auth 安全处理，应用不会读取或保存明文。'
              : '查看当前账号与云端同步的系统状态。'}
          </p>
          <nav className="account-settings-tabs" aria-label="账号设置导航">
            <button
              type="button"
              className={section === 'account' ? 'is-active' : undefined}
              onClick={() => setSection('account')}
            >
              账号信息
            </button>
            <button
              type="button"
              className={section === 'system' ? 'is-active' : undefined}
              onClick={() => setSection('system')}
            >
              系统设置
            </button>
          </nav>
        </header>

        {section === 'account' ? (
          <div className="account-settings-grid">
            <section className="account-settings-card" aria-labelledby="profile-settings-title">
              <header>
                <span className="account-settings-icon" aria-hidden="true">
                  ♙
                </span>
                <div>
                  <h2 id="profile-settings-title">个人资料</h2>
                  <p>显示名称会显示在右上角的账号菜单中。</p>
                </div>
              </header>
              <form onSubmit={(event) => void saveProfile(event)}>
                <div className="account-profile-preview">
                  <span className="account-settings-avatar" aria-hidden="true">
                    {displayName.slice(0, 1).toUpperCase()}
                  </span>
                  <div>
                    <strong>{displayName}</strong>
                    <small>{email ?? '云同步账号'}</small>
                  </div>
                </div>
                <label>
                  登录邮箱
                  <input type="email" value={email ?? ''} disabled />
                  <small>登录邮箱由账号系统维护，不能在这里修改。</small>
                </label>
                <label>
                  显示名称
                  <input
                    type="text"
                    autoComplete="nickname"
                    required
                    maxLength={40}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
                <button type="submit" disabled={savingProfile}>
                  {savingProfile ? '正在保存…' : '保存资料'}
                </button>
                {profileNotice && <p className="account-settings-success">{profileNotice}</p>}
                {profileError && (
                  <p className="account-settings-error" role="alert">
                    {profileError}
                  </p>
                )}
              </form>
            </section>

            <section className="account-settings-card" aria-labelledby="password-settings-title">
              <header>
                <span className="account-settings-icon" aria-hidden="true">
                  ⚿
                </span>
                <div>
                  <h2 id="password-settings-title">登录密码</h2>
                  <p>验证当前密码后，直接设置一个新的登录密码。</p>
                </div>
              </header>
              <form onSubmit={(event) => void savePassword(event)}>
                <label>
                  当前密码
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                  />
                </label>
                <label>
                  新密码
                  <input
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                  <small>至少 8 位，建议使用不易猜测且不与其他网站重复的密码。</small>
                </label>
                <label>
                  确认新密码
                  <input
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value)}
                  />
                </label>
                <button type="submit" disabled={savingPassword}>
                  {savingPassword ? '正在更新…' : '更新密码'}
                </button>
                {passwordNotice && <p className="account-settings-success">{passwordNotice}</p>}
                {passwordError && (
                  <p className="account-settings-error" role="alert">
                    {passwordError}
                  </p>
                )}
              </form>
            </section>
          </div>
        ) : (
          <section className="account-settings-card account-system-card">
            <header>
              <span className="account-settings-icon" aria-hidden="true">
                ⚙
              </span>
              <div>
                <h2>云端同步</h2>
                <p>账号状态和数据同步由当前登录会话自动管理。</p>
              </div>
            </header>
            <dl>
              <div>
                <dt>当前账号</dt>
                <dd>{email ?? '云同步账号'}</dd>
              </div>
              <div>
                <dt>数据保存</dt>
                <dd>已登录账号的乐园档案会同步到云端。</dd>
              </div>
              <div>
                <dt>游客模式</dt>
                <dd>游客档案只保存在当前浏览器，不会上传到云端。</dd>
              </div>
            </dl>
          </section>
        )}
      </div>
    </main>
  )
}
