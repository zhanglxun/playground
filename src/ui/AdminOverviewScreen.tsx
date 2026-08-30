import { useEffect, useState } from 'react'

import { getSupabaseClient } from '../supabase/client'

interface AdminSaveOverview {
  id: string
  user_id: string
  email: string | null
  theme_id: string
  slot_name: string
  save_version: number | null
  revision: number
  saved_at: string | null
  deleted_at: string | null
}

interface AdminOverviewScreenProps {
  onBack: () => void
}

export function AdminOverviewScreen({ onBack }: AdminOverviewScreenProps) {
  const client = getSupabaseClient()
  const [rows, setRows] = useState<AdminSaveOverview[]>([])
  const [loading, setLoading] = useState(Boolean(client))
  const [error, setError] = useState<string | null>(client ? null : '云端账号尚未配置。')
  const [resetTarget, setResetTarget] = useState<Pick<
    AdminSaveOverview,
    'email' | 'user_id'
  > | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [resetting, setResetting] = useState(false)
  const [resetMessage, setResetMessage] = useState<string | null>(null)
  const [resetError, setResetError] = useState<string | null>(null)

  useEffect(() => {
    if (!client) return
    let active = true
    void client
      .from('game_saves_admin_overview')
      .select(
        'id, user_id, email, theme_id, slot_name, save_version, revision, saved_at, deleted_at',
      )
      .order('saved_at', { ascending: false, nullsFirst: false })
      .then(({ data, error: loadError }) => {
        if (!active) return
        if (loadError) setError('无法读取管理摘要。请确认管理员迁移已部署。')
        else setRows((data ?? []) as AdminSaveOverview[])
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [client])

  const beginPasswordReset = (row: AdminSaveOverview): void => {
    setResetTarget({ email: row.email, user_id: row.user_id })
    setNewPassword('')
    setConfirmation('')
    setResetMessage(null)
    setResetError(null)
  }

  const resetPassword = async (): Promise<void> => {
    if (!client || !resetTarget) return
    setResetMessage(null)
    setResetError(null)
    if (newPassword.length < 8) {
      setResetError('新密码至少需要 8 位。')
      return
    }
    if (newPassword !== confirmation) {
      setResetError('两次输入的新密码不一致。')
      return
    }

    setResetting(true)
    const { error: invokeError } = await client.functions.invoke('admin-reset-user-password', {
      body: { password: newPassword, userId: resetTarget.user_id },
    })
    setResetting(false)
    if (invokeError) {
      setResetError('重置失败。请确认管理员权限和密码重置服务已部署。')
      return
    }
    setNewPassword('')
    setConfirmation('')
    setResetMessage(`${resetTarget.email ?? '该用户'} 的密码已重置。`)
  }

  return (
    <main className="admin-overview-screen">
      <header className="admin-overview-heading">
        <button type="button" onClick={onBack}>
          ← 返回我的档案
        </button>
        <span className="panel-label">管理员页面</span>
        <h1>全部乐园档案摘要</h1>
        <p>这里只显示管理摘要，不能进入其他用户的乐园，也不会读取他们的存档内容。</p>
      </header>
      {resetTarget && (
        <section className="admin-password-reset" aria-labelledby="admin-password-reset-title">
          <div>
            <span className="panel-label">账号安全</span>
            <h2 id="admin-password-reset-title">重置用户密码</h2>
            <p>{resetTarget.email ?? resetTarget.user_id}</p>
          </div>
          <label>
            新密码（至少 8 位）
            <input
              type="password"
              autoComplete="new-password"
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
              minLength={8}
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
            />
          </label>
          <div className="admin-password-reset-actions">
            <button type="button" onClick={() => void resetPassword()} disabled={resetting}>
              {resetting ? '正在重置…' : '确认重置'}
            </button>
            <button
              type="button"
              className="admin-secondary-button"
              onClick={() => setResetTarget(null)}
            >
              取消
            </button>
          </div>
          {resetMessage && <p className="admin-reset-message">{resetMessage}</p>}
          {resetError && (
            <p className="theme-save-error" role="alert">
              {resetError}
            </p>
          )}
        </section>
      )}
      {loading ? (
        <p className="admin-overview-status">正在读取档案摘要…</p>
      ) : error ? (
        <p className="admin-overview-status theme-save-error" role="alert">
          {error}
        </p>
      ) : rows.length === 0 ? (
        <p className="admin-overview-status">暂无可显示的乐园档案。</p>
      ) : (
        <div className="admin-overview-table-wrap">
          <table>
            <thead>
              <tr>
                <th>用户邮箱</th>
                <th>主题</th>
                <th>乐园名称</th>
                <th>存档版本</th>
                <th>修订号</th>
                <th>最后保存</th>
                <th>账号</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.email ?? '邮箱未知'}</td>
                  <td>{row.theme_id}</td>
                  <td>{row.slot_name}</td>
                  <td>{row.save_version ?? '—'}</td>
                  <td>{row.revision}</td>
                  <td>{formatSavedAt(row.saved_at)}</td>
                  <td>
                    <button
                      type="button"
                      className="admin-reset-button"
                      onClick={() => beginPasswordReset(row)}
                    >
                      重置密码
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  )
}

function formatSavedAt(value: string | null): string {
  if (!value) return '尚未保存'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '时间未知' : date.toLocaleString('zh-CN')
}
