import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'

import { getSupabaseClient } from '../supabase/client'

export interface SupabaseAuthState {
  enabled: boolean
  loading: boolean
  session: Session | null
  message: string | null
  error: string | null
  sendMagicLink: (email: string) => Promise<void>
  signOut: () => Promise<void>
}

export function useSupabaseAuth(): SupabaseAuthState {
  const client = getSupabaseClient()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(Boolean(client))
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!client) return
    let active = true
    void client.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return
      if (sessionError) setError('无法恢复云同步登录状态，请重新登录。')
      setSession(data.session)
      setLoading(false)
    })
    const { data } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return
      setSession(nextSession)
      setLoading(false)
      setError(null)
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [client])

  const sendMagicLink = useCallback(
    async (email: string): Promise<void> => {
      if (!client) return
      setError(null)
      setMessage(null)
      const { error: signInError } = await client.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: window.location.origin },
      })
      if (signInError) {
        console.error('[cloud-auth] sendMagicLink failed:', signInError)
        setError(`登录链接发送失败：${signInError.message}`)
        return
      }
      setMessage('登录链接已发送，请检查邮箱。')
    },
    [client],
  )

  const signOut = useCallback(async (): Promise<void> => {
    if (!client) return
    setError(null)
    const { error: signOutError } = await client.auth.signOut()
    if (signOutError) {
      setError('退出登录失败，请稍后再试。')
      return
    }
    setMessage('已退出云同步账号，本机游客乐园仍然保留。')
  }, [client])

  return {
    enabled: Boolean(client),
    loading,
    session,
    message,
    error,
    sendMagicLink,
    signOut,
  }
}
