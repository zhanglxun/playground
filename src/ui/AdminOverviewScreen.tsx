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
