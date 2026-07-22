import { mergePlayerProfiles, type PlayerProfile } from './PlayerProfile'
import type { PlayerProfileRepository } from './PlayerProfileRepository'
import type { CloudPlayerProfilePort } from './CloudPlayerProfileGateway'

export class PlayerProfileSyncService {
  constructor(
    private readonly local: PlayerProfileRepository,
    private readonly cloud: CloudPlayerProfilePort,
  ) {}

  async sync(userId: string): Promise<PlayerProfile> {
    const localProfile = await this.local.load()
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const remote = await this.cloud.load()
      if (!remote) {
        try {
          const created = await this.cloud.insert(userId, localProfile)
          await this.local.save(created.payload)
          return created.payload
        } catch (error) {
          if (attempt === 1) throw error
          continue
        }
      }
      if (remote.userId !== userId) throw new Error('云端玩家档案不属于当前账号')
      const merged = mergePlayerProfiles(localProfile, remote.payload)
      const updated = await this.cloud.conditionalUpdate(userId, merged, remote.revision)
      if (updated) {
        await this.local.save(updated.payload)
        return updated.payload
      }
    }
    throw new Error('玩家档案在同步期间持续变化，请稍后重试')
  }
}
