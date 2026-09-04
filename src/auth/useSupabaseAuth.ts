import { useCallback, useEffect, useState } from 'react'
import type { AuthChangeEvent, Session } from '@supabase/supabase-js'

import { getAuthErrorMessage } from './authErrors'
import { getSupabaseClient } from '../supabase/client'

export interface SupabaseAuthState {
  enabled: boolean
  loading: boolean
  session: Session | null
  isAdmin: boolean
  message: string | null
  error: string | null
  passwordRecovery: boolean
  signUp: (email: string, password: string) => Promise<boolean>
  verifySignUpCode: (email: string, token: string) => Promise<boolean>
  signInWithPassword: (email: string, password: string) => Promise<boolean>
  resetPassword: (email: string) => Promise<boolean>
  updatePassword: (password: string, currentPassword?: string) => Promise<boolean>
  updateProfile: (displayName: string) => Promise<boolean>
  signOut: () => Promise<void>
}

export function useSupabaseAuth(): SupabaseAuthState {
  const client = getSupabaseClient()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(Boolean(client))
  const [isAdmin, setIsAdmin] = useState(false)
  const [passwordRecovery, setPasswordRecovery] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const clearNotice = useCallback(() => {
    setError(null)
    setMessage(null)
  }, [])

  useEffect(() => {
    if (!client) return
    let active = true
    void client.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return
      if (sessionError) setError('无法恢复登录状态，请重新登录。')
      setSession(data.session)
      setLoading(false)
    })
    const { data } = client.auth.onAuthStateChange((event: AuthChangeEvent, nextSession) => {
      if (!active) return
      setSession(nextSession)
      setLoading(false)
      if (!nextSession) setIsAdmin(false)
      setPasswordRecovery(event === 'PASSWORD_RECOVERY')
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [client])

  useEffect(() => {
    if (!client || !session) return
    let active = true
    void client
      .from('user_roles')
      .select('role')
      .eq('user_id', session.user.id)
      .maybeSingle()
      .then(({ data, error: roleError }) => {
        if (!active) return
        if (roleError) {
          console.warn('[cloud-auth] unable to load role:', roleError.message)
          setIsAdmin(false)
          return
        }
        setIsAdmin(data?.role === 'admin')
      })
    return () => {
      active = false
    }
  }, [client, session])

  const signUp = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      if (!client) {
        setError('云端账号尚未配置，当前只能以游客模式体验。')
        return false
      }
      clearNotice()
      const { error: signUpError } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: window.location.origin },
      })
      if (signUpError) {
        setError(getAuthErrorMessage(signUpError))
        return false
      }
      setMessage('验证码已发送到邮箱，请输入 6 位数字完成注册。')
      return true
    },
    [clearNotice, client],
  )

  const verifySignUpCode = useCallback(
    async (email: string, token: string): Promise<boolean> => {
      if (!client) return false
      clearNotice()
      const { error: verifyError } = await client.auth.verifyOtp({
        email: email.trim(),
        token: token.trim(),
        type: 'signup',
      })
      if (verifyError) {
        setError(getAuthErrorMessage(verifyError))
        return false
      }
      setMessage('邮箱已确认，欢迎回来！')
      return true
    },
    [clearNotice, client],
  )

  const signInWithPassword = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      if (!client) {
        setError('云端账号尚未配置，当前只能以游客模式体验。')
        return false
      }
      clearNotice()
      const { error: signInError } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (signInError) {
        setError(getAuthErrorMessage(signInError))
        return false
      }
      return true
    },
    [clearNotice, client],
  )

  const resetPassword = useCallback(
    async (email: string): Promise<boolean> => {
      if (!client) return false
      clearNotice()
      const { error: resetError } = await client.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: window.location.origin,
      })
      if (resetError) {
        setError(getAuthErrorMessage(resetError))
        return false
      }
      setMessage('重设密码邮件已发送，请打开邮件中的链接继续。')
      return true
    },
    [clearNotice, client],
  )

  const updatePassword = useCallback(
    async (password: string, currentPassword?: string): Promise<boolean> => {
      if (!client) return false
      clearNotice()
      const { error: updateError } = await client.auth.updateUser({
        password,
        ...(currentPassword ? { current_password: currentPassword } : {}),
      })
      if (updateError) {
        setError(getAuthErrorMessage(updateError))
        return false
      }
      setPasswordRecovery(false)
      setMessage('密码已更新，请使用新密码登录。')
      return true
    },
    [clearNotice, client],
  )

  const updateProfile = useCallback(
    async (displayName: string): Promise<boolean> => {
      if (!client || !session) return false
      const name = displayName.trim()
      if (!name) {
        setError('显示名称不能为空。')
        return false
      }
      clearNotice()
      const { data, error: updateError } = await client.auth.updateUser({
        data: { ...session.user.user_metadata, display_name: name },
      })
      if (updateError) {
        setError(getAuthErrorMessage(updateError))
        return false
      }
      if (data.user) {
        setSession((current) => (current ? { ...current, user: data.user } : current))
      }
      setMessage('个人资料已更新。')
      return true
    },
    [clearNotice, client, session],
  )

  const signOut = useCallback(async (): Promise<void> => {
    if (!client) return
    clearNotice()
    const { error: signOutError } = await client.auth.signOut()
    if (signOutError) setError(getAuthErrorMessage(signOutError))
  }, [clearNotice, client])

  return {
    enabled: Boolean(client),
    loading,
    session,
    isAdmin,
    message,
    error,
    passwordRecovery,
    signUp,
    verifySignUpCode,
    signInWithPassword,
    resetPassword,
    updatePassword,
    updateProfile,
    signOut,
  }
}
