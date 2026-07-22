import { useState, type FormEvent } from 'react'

import type { SupabaseAuthState } from '../auth/useSupabaseAuth'

interface AuthPanelProps {
  auth: SupabaseAuthState
  guestImportAvailable: boolean
  onImportGuest: () => void
}

export function AuthPanel({ auth, guestImportAvailable, onImportGuest }: AuthPanelProps) {
  const [email, setEmail] = useState('')
  if (!auth.enabled) return null

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (email.trim()) void auth.sendMagicLink(email)
  }

  return (
    <section className="cloud-auth-panel" aria-label="云同步账号">
      <details>
        <summary className="cloud-account-chip">
          <span aria-hidden="true">☁️</span>
          <span className="cloud-account-label">
            {auth.loading
              ? '正在读取账号…'
              : auth.session
                ? (auth.session.user.email ?? '云同步账号')
                : '登录云同步'}
          </span>
          <span className="cloud-account-chevron" aria-hidden="true">
            ▾
          </span>
        </summary>
        <div className="cloud-account-popover">
          {auth.loading ? (
            <span>正在读取云同步账号…</span>
          ) : auth.session ? (
            <>
              <div className="cloud-account-copy">
                <strong>云同步已连接</strong>
                <small>{auth.session.user.email ?? '当前账号'}</small>
              </div>
              {guestImportAvailable && (
                <button type="button" onClick={onImportGuest}>
                  导入本机游客乐园
                </button>
              )}
              <button type="button" className="cloud-sign-out" onClick={() => void auth.signOut()}>
                退出登录
              </button>
            </>
          ) : (
            <form onSubmit={submit}>
              <label htmlFor="cloud-sync-email">邮箱 Magic Link 登录</label>
              <input
                id="cloud-sync-email"
                type="email"
                autoComplete="email"
                required
                placeholder="name@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <button type="submit">发送登录链接</button>
            </form>
          )}
          {auth.message && <small className="cloud-auth-message">{auth.message}</small>}
          {auth.error && (
            <small className="theme-save-error" role="alert">
              {auth.error}
            </small>
          )}
        </div>
      </details>
    </section>
  )
}
