import * as THREE from 'three'

import type { MapGrid } from '../../domain/world/MapGrid'
import { createCoveWaterEffects } from '../../themes/coralCove/coveWaterEffects'
import { LowPolyModelContext } from '../../themes/shared/lowPolyModelContext'

/** 离水面多高就算"离开水面"：水上飞机爬升出这个高度后不再出浪。 */
const AIRBORNE_ABOVE_WATER = 0.45

interface WakeChannel {
  source: THREE.Object3D
  effect: ReturnType<typeof createCoveWaterEffects>
  last: THREE.Vector3 | null
  speed: number
}

/**
 * 一台水上设施的尾浪：每个 `wakeSources` 部件一套与巡游小艇同款的尾浪 / 船头浪 / 飞沫
 * （`createCoveWaterEffects`），挂在世界空间里——已经画出去的白沫不能跟着船转。
 *
 * 船的速度由相邻两帧的世界位置差得出（再做一点平滑），航向取部件自身 +Z 轴的世界朝向；
 * 部件离开水面（水上飞机爬升后）就按静止处理，已有白沫自然淡出。
 */
export class FacilityWakes {
  private readonly root = new THREE.Group()
  private readonly ctx = new LowPolyModelContext(() => 0)
  private readonly channels: WakeChannel[]
  private readonly probe = new THREE.Vector3()
  private readonly forward = new THREE.Vector3()

  constructor(
    private readonly scene: THREE.Scene,
    grid: MapGrid,
    private readonly waterLevel: number,
    sources: readonly { object: THREE.Object3D; scale: number }[],
  ) {
    this.root.name = 'Facility wakes'
    // 白沫高度写死在水面上方 0.055（相对这个根），所以根要放在水面高度。
    this.root.position.y = waterLevel
    scene.add(this.root)
    // 海床采样只用来跳过"浅到露底"的地方：网格的 water 格才出白沫。
    const heightAt = (x: number, z: number) => {
      const cell = grid.worldToGrid({ x, z })
      return !cell || grid.getTerrain(cell) === 'water' ? -1 : 1
    }
    this.channels = sources.map(({ object, scale }) => ({
      source: object,
      effect: createCoveWaterEffects(this.ctx, this.root, { heightAt, scale }),
      last: null,
      speed: 0,
    }))
  }

  update(time: number, deltaSeconds: number): void {
    if (deltaSeconds <= 0) return
    for (const channel of this.channels) {
      channel.source.getWorldPosition(this.probe)
      channel.source.getWorldDirection(this.forward)
      const raw = channel.last ? this.probe.distanceTo(channel.last) / deltaSeconds : 0
      channel.last = (channel.last ?? new THREE.Vector3()).copy(this.probe)
      const onWater = this.probe.y < this.waterLevel + AIRBORNE_ABOVE_WATER
      const target = onWater && Number.isFinite(raw) ? Math.min(raw, 20) : 0
      channel.speed += (target - channel.speed) * Math.min(1, deltaSeconds * 6)
      channel.effect.update(time, {
        x: this.probe.x,
        z: this.probe.z,
        heading: Math.atan2(this.forward.x, this.forward.z),
        speed: onWater ? channel.speed : 0,
      })
    }
  }

  dispose(): void {
    this.scene.remove(this.root)
    this.ctx.dispose()
  }
}
