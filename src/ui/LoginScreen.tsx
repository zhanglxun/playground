import { useState, type FormEvent } from 'react'

import type { SupabaseAuthState } from '../auth/useSupabaseAuth'

type LoginMode = 'sign-in' | 'sign-up' | 'verify' | 'reset' | 'new-password'

interface LoginScreenProps {
  auth: SupabaseAuthState
  onTryGuest: () => void
}

export function LoginScreen({ auth, onTryGuest }: LoginScreenProps) {
  const [mode, setMode] = useState<LoginMode>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')

  const activeMode: LoginMode = auth.passwordRecovery ? 'new-password' : mode

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (activeMode === 'sign-in') {
      void auth.signInWithPassword(email, password)
      return
    }
    if (activeMode === 'sign-up') {
      void auth.signUp(email, password).then((sent) => {
        if (sent) setMode('verify')
      })
      return
    }
    if (activeMode === 'verify') {
      void auth.verifySignUpCode(email, confirmation)
      return
    }
    if (activeMode === 'reset') {
      void auth.resetPassword(email)
      return
    }
    void auth.updatePassword(password)
  }

  const title =
    activeMode === 'sign-in'
      ? '登录你的主题乐园'
      : activeMode === 'sign-up'
        ? '创建云端档案'
        : activeMode === 'verify'
          ? '确认邮箱'
          : activeMode === 'reset'
            ? '重设密码'
            : '设置新密码'

  return (
    <main className="login-screen">
      <div className="login-layout">
        <aside className="login-showcase" aria-label="主题插画展示区">
          <div className="login-brand-mark" aria-hidden="true">
            <span>TP</span>
          </div>
          <div className="login-showcase-copy">
            <span>世界主题护照</span>
            <h2>从第一座乐园开始，收藏属于你的每一次探索。</h2>
            <p>登录后同步你的乐园档案、主题收藏与游玩进度。</p>
          </div>
          <div className="login-showcase-visual" role="img" aria-label="主题插画预留区域" />
          <small>Theme Park Explorer</small>
        </aside>

        <section className="login-card" aria-label="账号登录">
          <div className="login-card-brand">
            <div className="login-brand-mark" aria-hidden="true">
              <span>TP</span>
            </div>
            <div>
              <strong>世界主题护照</strong>
              <span>Theme Park Explorer</span>
            </div>
          </div>
          <div className="login-card-heading">
            <h1>{title}</h1>
            <p>
              {activeMode === 'verify'
                ? `验证码已发送至 ${email || '你的邮箱'}。`
                : '登录后，你只能查看和同步属于自己的乐园档案。'}
            </p>
          </div>

          {!auth.enabled && (
            <p className="login-offline-notice" role="status">
              云端账号尚未配置，暂时只能使用游客体验。
            </p>
          )}

          <form className="login-form" onSubmit={submit}>
            {activeMode !== 'new-password' && (
              <label>
                邮箱
                <input
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="name@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
            )}
            {activeMode === 'verify' ? (
              <label>
                6 位验证码
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  minLength={6}
                  maxLength={6}
                  pattern="[0-9]{6}"
                  placeholder="123456"
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value.replace(/\D/g, ''))}
                />
              </label>
            ) : activeMode !== 'reset' ? (
              <label>
                {activeMode === 'new-password' ? '新密码' : '密码'}
                <input
                  type="password"
                  autoComplete={activeMode === 'sign-in' ? 'current-password' : 'new-password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
            ) : null}
            <button type="submit" className="login-primary" disabled={!auth.enabled}>
              {activeMode === 'sign-in'
                ? '登录'
                : activeMode === 'sign-up'
                  ? '发送验证码'
                  : activeMode === 'verify'
                    ? '确认并登录'
                    : activeMode === 'reset'
                      ? '发送重设邮件'
                      : '更新密码'}
            </button>
          </form>

          {auth.message && (
            <p className="login-message" role="status">
              {auth.message}
            </p>
          )}
          {auth.error && (
            <p className="login-error" role="alert">
              {auth.error}
            </p>
          )}

          <div className="login-links">
            {activeMode === 'sign-in' && (
              <>
                <button type="button" onClick={() => setMode('sign-up')}>
                  还没有账号？注册
                </button>
                <button type="button" onClick={() => setMode('reset')}>
                  忘记密码
                </button>
              </>
            )}
            {activeMode === 'sign-up' && (
              <button type="button" onClick={() => setMode('sign-in')}>
                返回登录
              </button>
            )}
            {activeMode === 'verify' && (
              <button type="button" onClick={() => setMode('sign-up')}>
                返回重新注册
              </button>
            )}
            {activeMode === 'reset' && (
              <button type="button" onClick={() => setMode('sign-in')}>
                返回登录
              </button>
            )}
          </div>

          <div className="guest-entry">
            <strong>想先试试看？</strong>
            <span>游客档案只保存在这台设备的浏览器中，不会上传到云端。</span>
            <button type="button" onClick={onTryGuest}>
              先以游客模式体验
            </button>
          </div>
        </section>
      </div>
    </main>
  )
}
