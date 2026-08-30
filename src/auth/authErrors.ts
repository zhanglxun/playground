interface AuthErrorLike {
  code?: string
  status?: number
  message?: string
}

const errorMessages: Record<string, string> = {
  invalid_credentials: '邮箱或密码不正确。',
  email_not_confirmed: '请先输入邮件中的 6 位验证码，完成邮箱确认。',
  weak_password: '密码强度不足，请使用更长、更不容易猜到的密码。',
  over_email_send_rate_limit: '邮件发送过于频繁，请稍后再试。',
  otp_expired: '验证码已过期，请重新注册以获取新的验证码。',
  invalid_otp: '验证码不正确，请检查后重试。',
  email_address_invalid: '请输入有效的邮箱地址。',
}

export function getAuthErrorMessage(error: AuthErrorLike): string {
  if (error.status === 429) return '操作过于频繁，请稍后再试。'
  const mappedMessage = error.code ? errorMessages[error.code] : undefined
  if (mappedMessage) return mappedMessage
  return error.message ?? '账号操作失败，请稍后再试。'
}
