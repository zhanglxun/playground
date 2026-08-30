import { describe, expect, it } from 'vitest'

import { getAuthErrorMessage } from './authErrors'

describe('getAuthErrorMessage', () => {
  it('maps known Supabase auth error codes to clear Chinese messages', () => {
    expect(getAuthErrorMessage({ code: 'invalid_credentials' })).toBe('邮箱或密码不正确。')
    expect(getAuthErrorMessage({ code: 'email_not_confirmed' })).toContain('6 位验证码')
  })

  it('prioritizes HTTP rate limiting and keeps an unknown service message', () => {
    expect(getAuthErrorMessage({ status: 429, message: 'ignored' })).toBe(
      '操作过于频繁，请稍后再试。',
    )
    expect(getAuthErrorMessage({ message: 'service detail' })).toBe('service detail')
  })
})
