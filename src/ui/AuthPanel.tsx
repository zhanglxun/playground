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
      {auth.loading ? (
        <span>正在读取云同步账号…</span>
      ) : auth.session ? (
        <>
          <div>
            <strong>云同步已登录</strong>
            <small>{auth.session.user.email ?? '当前账号'}</small>
          </div>
          {guestImportAvailable && (
            <button type="button" onClick={onImportGuest}>
              导入本机游客乐园
            </button>
          )}
          <button type="button" onClick={() => void auth.signOut()}>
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
    </section>
  )
}
