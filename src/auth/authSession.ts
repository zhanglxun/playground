import type { AuthChangeEvent, Session } from '@supabase/supabase-js'

export interface AuthSessionState {
  loading: boolean
  session: Session | null
  isAdmin: boolean
  passwordRecovery: boolean
}

export function createAuthSessionState(enabled: boolean): AuthSessionState {
  return {
    loading: enabled,
    session: null,
    isAdmin: false,
    passwordRecovery: false,
  }
}

/** Apply the initial session lookup without preserving privileges from an old session. */
export function restoreAuthSession(session: Session | null): AuthSessionState {
  return {
    loading: false,
    session,
    isAdmin: false,
    passwordRecovery: false,
  }
}

/**
 * Supabase can emit a sign-out after an expired or revoked session. Reset any
 * derived privilege at the same time so it is never shown for another user.
 */
export function applyAuthSessionEvent(
  current: AuthSessionState,
  event: AuthChangeEvent,
  session: Session | null,
): AuthSessionState {
  const sessionChanged = current.session?.user.id !== session?.user.id
  return {
    loading: false,
    session,
    isAdmin: !session || sessionChanged ? false : current.isAdmin,
    passwordRecovery: event === 'PASSWORD_RECOVERY',
  }
}

export function setCurrentUserAdmin(
  current: AuthSessionState,
  userId: string,
  isAdmin: boolean,
): AuthSessionState {
  if (current.session?.user.id !== userId) return current
  return { ...current, isAdmin }
}
