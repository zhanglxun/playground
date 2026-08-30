import { createClient } from 'npm:@supabase/supabase-js@2.110.8'

interface ResetPasswordRequest {
  password?: unknown
  userId?: unknown
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function json(body: Record<string, unknown>, status = 200, request?: Request): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Origin': request?.headers.get('origin') ?? '*',
      'Content-Type': 'application/json',
      Vary: 'Origin',
    },
  })
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return json({}, 204, request)
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, request)

  try {
    const authorization = request.headers.get('authorization')
    const accessToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
    if (!accessToken) return json({ error: 'Unauthorized' }, 401, request)

    const admin = createClient(
      requiredEnv('SUPABASE_URL'),
      requiredEnv('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { autoRefreshToken: false, persistSession: false } },
    )
    const {
      data: { user: caller },
      error: callerError,
    } = await admin.auth.getUser(accessToken)
    if (callerError || !caller) return json({ error: 'Unauthorized' }, 401, request)

    const { data: role, error: roleError } = await admin
      .from('user_roles')
      .select('role')
      .eq('user_id', caller.id)
      .maybeSingle()
    if (roleError || role?.role !== 'admin') return json({ error: 'Forbidden' }, 403, request)

    const input = (await request.json()) as ResetPasswordRequest
    if (typeof input.userId !== 'string' || !UUID_PATTERN.test(input.userId)) {
      return json({ error: 'Invalid user ID' }, 400, request)
    }
    if (typeof input.password !== 'string' || input.password.length < 8) {
      return json({ error: 'Password must be at least 8 characters' }, 400, request)
    }

    const { error: updateError } = await admin.auth.admin.updateUserById(input.userId, {
      password: input.password,
    })
    if (updateError) {
      console.error('Unable to reset user password', updateError.message)
      return json({ error: 'Unable to reset password' }, 500, request)
    }

    return json({ ok: true }, 200, request)
  } catch (error) {
    console.error('Admin password reset failed', error)
    return json({ error: 'Unable to reset password' }, 500, request)
  }
})
