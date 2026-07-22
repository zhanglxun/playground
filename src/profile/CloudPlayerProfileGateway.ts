import type { SupabaseClient } from '@supabase/supabase-js'

import { validatePlayerProfile, type PlayerProfile } from './PlayerProfile'

export interface CloudPlayerProfileRecord {
  userId: string
  payload: PlayerProfile
  revision: number
  clientSavedAt: string
  updatedAt: string
}

export interface CloudPlayerProfilePort {
  load(): Promise<CloudPlayerProfileRecord | null>
  insert(userId: string, profile: PlayerProfile): Promise<CloudPlayerProfileRecord>
  conditionalUpdate(
    userId: string,
    profile: PlayerProfile,
    baseRevision: number,
  ): Promise<CloudPlayerProfileRecord | null>
}

const COLUMNS = 'user_id,payload,revision,client_saved_at,updated_at'

export class CloudPlayerProfileGateway implements CloudPlayerProfilePort {
  constructor(private readonly client: SupabaseClient) {}

  async load(): Promise<CloudPlayerProfileRecord | null> {
    const { data, error } = await this.client.from('player_profiles').select(COLUMNS).maybeSingle()
    if (error) throw new Error(`读取云端玩家档案失败：${error.message}`)
    return data ? toRecord(data) : null
  }

  async insert(userId: string, profile: PlayerProfile): Promise<CloudPlayerProfileRecord> {
    const { data, error } = await this.client
      .from('player_profiles')
      .insert(toWriteRow(userId, profile))
      .select(COLUMNS)
      .single()
    if (error) throw new Error(`创建云端玩家档案失败：${error.message}`)
    return toRecord(data)
  }

  async conditionalUpdate(
    userId: string,
    profile: PlayerProfile,
    baseRevision: number,
  ): Promise<CloudPlayerProfileRecord | null> {
    const { data, error } = await this.client
      .from('player_profiles')
      .update(toWriteRow(userId, profile))
      .eq('user_id', userId)
      .eq('revision', baseRevision)
      .select(COLUMNS)
      .maybeSingle()
    if (error) throw new Error(`更新云端玩家档案失败：${error.message}`)
    return data ? toRecord(data) : null
  }
}

function toWriteRow(userId: string, profile: PlayerProfile): Record<string, unknown> {
  validatePlayerProfile(profile)
  return {
    user_id: userId,
    payload: profile,
    profile_version: profile.version,
    client_saved_at: new Date().toISOString(),
  }
}

function toRecord(row: Record<string, unknown>): CloudPlayerProfileRecord {
  validatePlayerProfile(row.payload)
  return {
    userId: String(row.user_id),
    payload: structuredClone(row.payload),
    revision: Number(row.revision),
    clientSavedAt: String(row.client_saved_at),
    updatedAt: String(row.updated_at),
  }
}
