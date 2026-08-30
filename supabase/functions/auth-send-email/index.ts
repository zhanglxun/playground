import { Webhook } from 'https://esm.sh/standardwebhooks@1.0.0'
import nodemailer from 'npm:nodemailer@^9'

interface AuthEmailPayload {
  user: {
    email: string
    new_email?: string
  }
  email_data: {
    email_action_type: string
    redirect_to: string
    token: string
    token_hash: string
    token_new: string
    token_hash_new: string
  }
}

interface AuthEmail {
  html: string
  subject: string
  text: string
  to: string
}

interface SmtpSettings {
  from: string
  host: string
  password: string
  port: number
  senderName: string
  username: string
}

const escapeHtml = (value: string): string =>
  value.replace(/[&<>'"]/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;',
    }
    return entities[character]
  })

function requireEnv(name: string): string {
  const value = Deno.env.get(name)?.trim()
  if (!value) throw new Error(`缺少 Supabase Secret：${name}`)
  return value
}

function readSettings(): SmtpSettings {
  const port = Number.parseInt(requireEnv('SMTP_PORT'), 10)
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error('SMTP_PORT 必须是有效端口号')
  }
  return {
    from: requireEnv('SMTP_FROM'),
    host: requireEnv('SMTP_HOST'),
    password: requireEnv('SMTP_PASSWORD'),
    port,
    senderName: requireEnv('SMTP_SENDER_NAME'),
    username: requireEnv('SMTP_USERNAME'),
  }
}

function emailAddress(value: string): string {
  const address = value.match(/<([^>]+)>/)?.[1] ?? value
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(address)) {
    throw new Error('SMTP_FROM 不是有效邮箱地址')
  }
  return address
}

function actionLink(payload: AuthEmailPayload, tokenHash = payload.email_data.token_hash): string {
  const url = new URL('/auth/v1/verify', requireEnv('SUPABASE_URL'))
  url.searchParams.set('token', tokenHash)
  url.searchParams.set('type', payload.email_data.email_action_type)
  url.searchParams.set('redirect_to', payload.email_data.redirect_to)
  return url.toString()
}

function emailForAction(payload: AuthEmailPayload, to: string, tokenHash?: string): AuthEmail {
  const { email_action_type: action, token } = payload.email_data
  const link = actionLink(payload, tokenHash)

  if (action === 'signup') {
    return {
      subject: '主题乐园：确认你的邮箱',
      to,
      text: `你的主题乐园邮箱验证码是：${token}。验证码将在一小时后失效。`,
      html: `<h2>确认你的邮箱</h2><p>你的主题乐园邮箱验证码是：</p><p style="font-size:24px;font-weight:700;letter-spacing:4px">${escapeHtml(token)}</p><p>验证码将在一小时后失效。若不是你本人操作，请忽略此邮件。</p>`,
    }
  }

  if (action === 'recovery') {
    return {
      subject: '主题乐园：重设密码',
      to,
      text: `我们收到重设密码请求。请打开以下链接设置新密码：\n${link}\n\n若不是你本人操作，请忽略此邮件。`,
      html: `<h2>重设密码</h2><p>我们收到重设密码请求。请点击下方链接设置新密码：</p><p><a href="${escapeHtml(link)}">重设密码</a></p><p>若不是你本人操作，请忽略此邮件。</p>`,
    }
  }

  const labels: Record<string, string> = {
    email_change: '确认新的邮箱地址',
    invite: '接受邀请',
    magiclink: '登录主题乐园',
    reauthentication: '验证你的身份',
  }
  const label = labels[action] ?? '继续操作'
  return {
    subject: `主题乐园：${label}`,
    to,
    text: `请打开以下链接${label}：\n${link}\n\n若不是你本人操作，请忽略此邮件。`,
    html: `<h2>${escapeHtml(label)}</h2><p>请点击下方链接${escapeHtml(label)}：</p><p><a href="${escapeHtml(link)}">${escapeHtml(label)}</a></p><p>若不是你本人操作，请忽略此邮件。</p>`,
  }
}

function emailsForPayload(payload: AuthEmailPayload): AuthEmail[] {
  if (payload.email_data.email_action_type !== 'email_change' || !payload.user.new_email) {
    return [emailForAction(payload, payload.user.email)]
  }

  const emails: AuthEmail[] = []
  if (payload.email_data.token_hash_new) {
    emails.push(emailForAction(payload, payload.user.email, payload.email_data.token_hash_new))
  }
  if (payload.email_data.token_hash) {
    const email = emailForAction(payload, payload.user.new_email, payload.email_data.token_hash)
    emails.push({
      ...email,
      text: email.text.replace(payload.email_data.token, payload.email_data.token_new),
    })
  }
  return emails
}

async function sendThroughTencent(email: AuthEmail, settings: SmtpSettings): Promise<void> {
  const recipient = emailAddress(email.to)
  const sender = emailAddress(settings.from)
  const transport = nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.port === 465,
    auth: { user: settings.username, pass: settings.password },
  })
  const messageId = `<${Date.now()}.${crypto.randomUUID()}@${sender.split('@')[1]}>`
  await transport.sendMail({
    from: `${settings.senderName} <${sender}>`,
    to: recipient,
    subject: email.subject,
    text: email.text,
    html: email.html,
    messageId,
  })
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405 })

  try {
    const payload = await request.text()
    const secret = requireEnv('SEND_EMAIL_HOOK_SECRET').replace('v1,whsec_', '')
    const webhook = new Webhook(secret)
    const authEmail = webhook.verify(
      payload,
      Object.fromEntries(request.headers),
    ) as AuthEmailPayload
    const settings = readSettings()
    const emails = emailsForPayload(authEmail)
    if (!emails.length) throw new Error('没有可发送的认证邮件')
    await Promise.all(emails.map((email) => sendThroughTencent(email, settings)))
    return new Response('{}', { headers: { 'Content-Type': 'application/json' } })
  } catch (error) {
    console.error(error)
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : '邮件发送失败' }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      },
    )
  }
})
