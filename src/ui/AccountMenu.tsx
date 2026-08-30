import { useState, type FormEvent } from 'react'

interface AccountMenuProps {
  email: string | null | undefined
  isAdmin: boolean
  onUpdatePassword: (password: string, currentPassword: string) => Promise<boolean>
  onOpenAdmin: () => void
  onSignOut: () => void
}

export function AccountMenu({
  email,
  isAdmin,
  onUpdatePassword,
  onOpenAdmin,
  onSignOut,
}: AccountMenuProps) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const changePassword = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    setMessage(null)
    setError(null)
    if (newPassword.length < 8) {
      setError('新密码至少需要 8 位。')
      return
    }
    if (newPassword !== confirmation) {
      setError('两次输入的新密码不一致。')
      return
    }

    setSaving(true)
    const updated = await onUpdatePassword(newPassword, currentPassword)
    setSaving(false)
    if (!updated) {
      setError('密码未更新，请确认当前密码后重试。')
      return
    }
    setCurrentPassword('')
    setNewPassword('')
    setConfirmation('')
    setMessage('密码已更新。下次登录请使用新密码。')
  }

  return (
    <section className="cloud-auth-panel" aria-label="当前账号">
      <details>
        <summary className="cloud-account-chip">
          <span className="cloud-account-label">☁️ {email ?? '云同步账号'}</span>
          <span className="cloud-account-chevron" aria-hidden="true">
            ▼
          </span>
        </summary>
        <div className="cloud-account-popover">
          <div className="cloud-account-copy">
            <strong>账号安全</strong>
            <small>{email ?? '云同步账号'}</small>
          </div>
          <form onSubmit={(event) => void changePassword(event)}>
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
              新密码（至少 8 位）
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
              />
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
            <button type="submit" disabled={saving}>
              {saving ? '正在更新…' : '修改密码'}
            </button>
          </form>
          {message && <small className="cloud-auth-message">{message}</small>}
          {error && (
            <small className="cloud-auth-error" role="alert">
              {error}
            </small>
          )}
          {isAdmin && (
            <button type="button" onClick={onOpenAdmin}>
              管理后台
            </button>
          )}
          <button type="button" className="cloud-sign-out" onClick={onSignOut}>
            退出登录
          </button>
        </div>
      </details>
    </section>
  )
}
