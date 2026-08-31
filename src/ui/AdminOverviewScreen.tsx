import { useEffect, useMemo, useState } from 'react'

import { getSupabaseClient } from '../supabase/client'

interface AdminAccount {
  created_at: string
  display_name: string | null
  email: string
  id: string
}

interface AdminSaveOverview {
  id: string
  user_id: string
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
  const [accounts, setAccounts] = useState<AdminAccount[]>([])
  const [saves, setSaves] = useState<AdminSaveOverview[]>([])
  const [loading, setLoading] = useState(Boolean(client))
  const [error, setError] = useState<string | null>(client ? null : '云端账号尚未配置。')

  useEffect(() => {
    if (!client) return
    let active = true
    void Promise.all([
      client
        .from('account_profiles')
        .select('id, email, display_name, created_at')
        .order('created_at', { ascending: false }),
      client
        .from('game_saves_admin_overview')
        .select('id, user_id, theme_id, slot_name, save_version, revision, saved_at, deleted_at')
        .order('saved_at', { ascending: false, nullsFirst: false }),
    ]).then(([accountsResult, savesResult]) => {
      if (!active) return
      if (accountsResult.error || savesResult.error) {
        setError('无法读取用户管理摘要。请确认管理员迁移已部署，并重新登录管理员账号。')
      } else {
        setAccounts((accountsResult.data ?? []) as AdminAccount[])
        setSaves((savesResult.data ?? []) as AdminSaveOverview[])
      }
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [client])

  const accountsWithSaves = useMemo(
    () =>
      accounts.map((account) => ({
        ...account,
        saves: saves.filter((save) => save.user_id === account.id && !save.deleted_at),
      })),
    [accounts, saves],
  )

  const activeSaveCount = saves.filter((save) => !save.deleted_at).length

  return (
    <main className="admin-overview-screen">
      <header className="admin-overview-heading">
        <button type="button" onClick={onBack}>
          ← 返回我的档案
        </button>
        <span className="panel-label">管理员页面</span>
        <h1>用户与场景档案管理</h1>
        <p>查看已注册账号及其创建的主题场景档案。这里不展示场景存档内容或账号密码。</p>
      </header>

      {loading ? (
        <p className="admin-overview-status">正在读取用户与档案摘要…</p>
      ) : error ? (
        <p className="admin-overview-status theme-save-error" role="alert">
          {error}
        </p>
      ) : (
        <>
          <section className="admin-summary-grid" aria-label="用户管理统计">
            <article>
              <span>注册用户</span>
              <strong>{accounts.length}</strong>
            </article>
            <article>
              <span>已创建场景</span>
              <strong>{activeSaveCount}</strong>
            </article>
            <article>
              <span>尚未建档用户</span>
              <strong>
                {accountsWithSaves.filter((account) => account.saves.length === 0).length}
              </strong>
            </article>
          </section>

          {accountsWithSaves.length === 0 ? (
            <p className="admin-overview-status">当前还没有注册用户。</p>
          ) : (
            <section className="admin-user-grid" aria-label="注册用户列表">
              {accountsWithSaves.map((account) => (
                <article className="admin-user-card" key={account.id}>
                  <header>
                    <span className="admin-user-avatar" aria-hidden="true">
                      {(account.display_name || account.email).slice(0, 1).toUpperCase()}
                    </span>
                    <div>
                      <h2>{account.display_name || account.email.split('@')[0]}</h2>
                      <p>{account.email}</p>
                    </div>
                    <small>注册于 {formatSavedAt(account.created_at)}</small>
                  </header>
                  <div className="admin-user-scenes">
                    <div>
                      <strong>创建的场景档案</strong>
                      <span>{account.saves.length}</span>
                    </div>
                    {account.saves.length === 0 ? (
                      <p>该账号尚未创建主题场景。</p>
                    ) : (
                      <ul>
                        {account.saves.map((save) => (
                          <li key={save.id}>
                            <div>
                              <strong>{save.slot_name}</strong>
                              <span>{save.theme_id}</span>
                            </div>
                            <small>
                              修订 {save.revision} · {formatSavedAt(save.saved_at)}
                            </small>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </article>
              ))}
            </section>
          )}
        </>
      )}
    </main>
  )
}

function formatSavedAt(value: string | null): string {
  if (!value) return '尚未保存'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '时间未知' : date.toLocaleString('zh-CN')
}
