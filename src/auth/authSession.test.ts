import { describe, expect, it } from 'vitest'
import type { Session } from '@supabase/supabase-js'

import {
  applyAuthSessionEvent,
  createAuthSessionState,
  restoreAuthSession,
  setCurrentUserAdmin,
} from './authSession'

function sessionFor(userId: string): Session {
  return { user: { id: userId } } as Session
}

describe('auth session state', () => {
  it('finishes loading when a stored session is restored and waits to reload privileges', () => {
    const restored = restoreAuthSession(sessionFor('user-a'))

    expect(createAuthSessionState(true)).toMatchObject({ loading: true, session: null })
    expect(restored).toMatchObject({
      loading: false,
      session: { user: { id: 'user-a' } },
      isAdmin: false,
      passwordRecovery: false,
    })
  })

  it('clears session-derived privileges when an expired session signs out', () => {
    const signedIn = setCurrentUserAdmin(restoreAuthSession(sessionFor('admin')), 'admin', true)

    expect(applyAuthSessionEvent(signedIn, 'SIGNED_OUT', null)).toMatchObject({
      loading: false,
      session: null,
      isAdmin: false,
      passwordRecovery: false,
    })
  })

  it('never carries an administrator flag across an account switch', () => {
    const signedIn = setCurrentUserAdmin(restoreAuthSession(sessionFor('admin')), 'admin', true)

    expect(applyAuthSessionEvent(signedIn, 'SIGNED_IN', sessionFor('member'))).toMatchObject({
      session: { user: { id: 'member' } },
      isAdmin: false,
    })
  })

  it('enters password recovery only for the dedicated Supabase event', () => {
    const initial = restoreAuthSession(sessionFor('member'))

    expect(
      applyAuthSessionEvent(initial, 'PASSWORD_RECOVERY', sessionFor('member')).passwordRecovery,
    ).toBe(true)
    expect(
      applyAuthSessionEvent(initial, 'TOKEN_REFRESHED', sessionFor('member')).passwordRecovery,
    ).toBe(false)
  })
})
