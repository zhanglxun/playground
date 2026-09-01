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

const ACCOUNTS_PER_PAGE = 10
const SAVES_PER_PAGE = 10

export function AdminOverviewScreen({ onBack }: AdminOverviewScreenProps) {
  const client = getSupabaseClient()
  const [accounts, setAccounts] = useState<AdminAccount[]>([])
  const [saves, setSaves] = useState<AdminSaveOverview[]>([])
  const [loading, setLoading] = useState(Boolean(client))
  const [error, setError] = useState<string | null>(client ? null : '云端账号尚未配置。')
  const [accountQuery, setAccountQuery] = useState('')
  const [accountPage, setAccountPage] = useState(1)
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null)
  const [savePage, setSavePage] = useState(1)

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

  const accountRows = useMemo(
    () =>
      accounts.map((account) => ({
        ...account,
        saves: saves.filter((save) => save.user_id === account.id && !save.deleted_at),
      })),
    [accounts, saves],
  )

  const filteredAccounts = useMemo(() => {
    const keyword = accountQuery.trim().toLocaleLowerCase()
    if (!keyword) return accountRows
    return accountRows.filter((account) =>
      [account.display_name, account.email].some((value) =>
        value?.toLocaleLowerCase().includes(keyword),
      ),
    )
  }, [accountQuery, accountRows])

  const accountPageCount = Math.max(1, Math.ceil(filteredAccounts.length / ACCOUNTS_PER_PAGE))
  const safeAccountPage = Math.min(accountPage, accountPageCount)
  const visibleAccounts = useMemo(
    () =>
      filteredAccounts.slice(
        (safeAccountPage - 1) * ACCOUNTS_PER_PAGE,
        safeAccountPage * ACCOUNTS_PER_PAGE,
      ),
    [filteredAccounts, safeAccountPage],
  )
  const selectedAccount =
    filteredAccounts.find((account) => account.id === selectedAccountId) ??
    visibleAccounts[0] ??
    null
  const selectedSaves = selectedAccount?.saves ?? []
  const savePageCount = Math.max(1, Math.ceil(selectedSaves.length / SAVES_PER_PAGE))
  const safeSavePage = Math.min(savePage, savePageCount)
  const visibleSaves = selectedSaves.slice(
    (safeSavePage - 1) * SAVES_PER_PAGE,
    safeSavePage * SAVES_PER_PAGE,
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
        <p>按用户检索并查看主题场景档案摘要。这里不展示场景存档内容或账号密码。</p>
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
              <strong>{accountRows.filter((account) => account.saves.length === 0).length}</strong>
            </article>
          </section>

          <section className="admin-directory-layout" aria-label="用户与场景档案列表">
            <aside className="admin-account-directory">
              <div className="admin-directory-heading">
                <div>
                  <span>注册用户</span>
                  <strong>{filteredAccounts.length}</strong>
                </div>
                <label className="admin-search-field">
                  <span className="sr-only">搜索用户</span>
                  <span aria-hidden="true">⌕</span>
                  <input
                    type="search"
                    value={accountQuery}
                    onChange={(event) => {
                      setAccountQuery(event.target.value)
                      setAccountPage(1)
                      setSelectedAccountId(null)
                      setSavePage(1)
                    }}
                    placeholder="搜索名称或邮箱"
                  />
                </label>
              </div>

              {filteredAccounts.length === 0 ? (
                <p className="admin-directory-empty">没有匹配的注册用户。</p>
              ) : (
                <>
                  <ul className="admin-account-list">
                    {visibleAccounts.map((account) => (
                      <li key={account.id}>
                        <button
                          type="button"
                          className={account.id === selectedAccount?.id ? 'is-selected' : undefined}
                          onClick={() => {
                            setSelectedAccountId(account.id)
                            setSavePage(1)
                          }}
                        >
                          <span className="admin-user-avatar" aria-hidden="true">
                            {getAccountLabel(account).slice(0, 1).toUpperCase()}
                          </span>
                          <span className="admin-account-list-copy">
                            <strong>{getAccountLabel(account)}</strong>
                            <small>{account.email}</small>
                          </span>
                          <span className="admin-account-save-count">{account.saves.length}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <Pagination
                    currentPage={safeAccountPage}
                    label="位用户"
                    onChange={(page) => {
                      setAccountPage(page)
                      setSelectedAccountId(null)
                      setSavePage(1)
                    }}
                    pageCount={accountPageCount}
                    perPage={ACCOUNTS_PER_PAGE}
                    total={filteredAccounts.length}
                  />
                </>
              )}
            </aside>

            <section className="admin-account-detail" aria-live="polite">
              {selectedAccount ? (
                <>
                  <header className="admin-account-detail-header">
                    <span className="admin-user-avatar" aria-hidden="true">
                      {getAccountLabel(selectedAccount).slice(0, 1).toUpperCase()}
                    </span>
                    <div>
                      <h2>{getAccountLabel(selectedAccount)}</h2>
                      <p>{selectedAccount.email}</p>
                    </div>
                    <span className="admin-account-state">已注册</span>
                  </header>

                  <dl className="admin-account-metrics">
                    <div>
                      <dt>注册时间</dt>
                      <dd>{formatSavedAt(selectedAccount.created_at)}</dd>
                    </div>
                    <div>
                      <dt>场景档案</dt>
                      <dd>
                        {selectedSaves.length} 个 · {getThemeCount(selectedSaves)} 个主题
                      </dd>
                    </div>
                    <div>
                      <dt>累计修订</dt>
                      <dd>{selectedSaves.reduce((total, save) => total + save.revision, 0)} 次</dd>
                    </div>
                    <div>
                      <dt>最后活动</dt>
                      <dd>{formatSavedAt(selectedSaves[0]?.saved_at ?? null)}</dd>
                    </div>
                  </dl>

                  <div className="admin-scene-section-heading">
                    <div>
                      <h3>场景档案</h3>
                      <span>{selectedSaves.length}</span>
                    </div>
                    <p>仅展示名称、主题与修订元数据。</p>
                  </div>

                  {selectedSaves.length === 0 ? (
                    <p className="admin-detail-empty">该用户尚未创建主题场景档案。</p>
                  ) : (
                    <>
                      <div className="admin-scene-table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>档案名称</th>
                              <th>主题场景</th>
                              <th>修订次数</th>
                              <th>最后修改</th>
                            </tr>
                          </thead>
                          <tbody>
                            {visibleSaves.map((save) => (
                              <tr key={save.id}>
                                <td>{save.slot_name}</td>
                                <td>{save.theme_id}</td>
                                <td>{save.revision}</td>
                                <td>{formatSavedAt(save.saved_at)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <Pagination
                        currentPage={safeSavePage}
                        label="个档案"
                        onChange={setSavePage}
                        pageCount={savePageCount}
                        perPage={SAVES_PER_PAGE}
                        total={selectedSaves.length}
                      />
                    </>
                  )}
                </>
              ) : (
                <p className="admin-detail-empty">从左侧列表选择一位用户，查看其场景档案摘要。</p>
              )}
            </section>
          </section>
        </>
      )}
    </main>
  )
}

interface PaginationProps {
  currentPage: number
  label: string
  onChange: (page: number) => void
  pageCount: number
  perPage: number
  total: number
}

function Pagination({ currentPage, label, onChange, pageCount, perPage, total }: PaginationProps) {
  const first = total === 0 ? 0 : (currentPage - 1) * perPage + 1
  const last = Math.min(currentPage * perPage, total)

  return (
    <footer className="admin-pagination">
      <span>
        {first}–{last} / {total} {label}
      </span>
      <div>
        <button
          type="button"
          disabled={currentPage === 1}
          onClick={() => onChange(currentPage - 1)}
          aria-label="上一页"
        >
          ‹
        </button>
        {getPageNumbers(currentPage, pageCount).map((page) => (
          <button
            key={page}
            type="button"
            className={page === currentPage ? 'is-current' : undefined}
            onClick={() => onChange(page)}
            aria-current={page === currentPage ? 'page' : undefined}
          >
            {page}
          </button>
        ))}
        <button
          type="button"
          disabled={currentPage === pageCount}
          onClick={() => onChange(currentPage + 1)}
          aria-label="下一页"
        >
          ›
        </button>
      </div>
    </footer>
  )
}

function getPageNumbers(currentPage: number, pageCount: number): number[] {
  const start = Math.max(1, Math.min(currentPage - 1, pageCount - 2))
  const end = Math.min(pageCount, start + 2)
  return Array.from({ length: end - start + 1 }, (_, index) => start + index)
}

function getAccountLabel(account: AdminAccount): string {
  return account.display_name || account.email.split('@')[0] || account.email
}

function getThemeCount(saves: AdminSaveOverview[]): number {
  return new Set(saves.map((save) => save.theme_id)).size
}

function formatSavedAt(value: string | null): string {
  if (!value) return '尚未保存'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '时间未知' : date.toLocaleString('zh-CN')
}
