interface AccountMenuProps {
  email: string | null | undefined
  isAdmin: boolean
  onOpenAdmin: () => void
  onSignOut: () => void
}

export function AccountMenu({ email, isAdmin, onOpenAdmin, onSignOut }: AccountMenuProps) {
  return (
    <section className="account-menu" aria-label="当前账号">
      <span>☁️ {email ?? '云同步账号'}</span>
      {isAdmin && (
        <button type="button" onClick={onOpenAdmin}>
          管理后台
        </button>
      )}
      <button type="button" onClick={onSignOut}>
        退出登录
      </button>
    </section>
  )
}
