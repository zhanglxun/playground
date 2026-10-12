import * as THREE from 'three'
import { TUNNELS } from '../../data/alpineTransit'
import { type AlpenglowUniforms } from './goldenPeakAlpenglow'
import { DOME, FALL_BEARING, GROUND_Y, LAKE_Y, goldenPeakHeight } from './goldenPeakLakeTerrain'
import { MASSIF_STREAM, MASSIF_SURFACE } from './goldenPeakMountainShape'
import { createMountainMesh } from './goldenPeakMountainMesh'

export function createMassifRock(glow: AlpenglowUniforms) {
  return createMountainMesh(MASSIF_SURFACE, 'massif', glow)
}

/**
 * 瀑布崖沿：顺着山顶溪往下，岩面第一次陡过 1.6 的地方。返回崖沿点与溪在崖沿上方的那一段。
 */
export function fallLip(): { lip: THREE.Vector3; stream: THREE.Vector3[] } {
  const stream: THREE.Vector3[] = []
  for (let i = 0; i < MASSIF_STREAM.length - 1; i++) {
    const [ax, az] = MASSIF_STREAM[i]!,
      [bx, bz] = MASSIF_STREAM[i + 1]!
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.6)
    for (let k = 0; k < n; k++) {
      const x = ax + ((bx - ax) * k) / n,
        z = az + ((bz - az) * k) / n
      if (MASSIF_SURFACE.sample(x, z).slope > 1.6)
        return { lip: new THREE.Vector3(x, GROUND_Y + MASSIF_SURFACE.height(x, z), z), stream }
      stream.push(new THREE.Vector3(x, GROUND_Y + MASSIF_SURFACE.height(x, z), z))
    }
  }
  const last = stream.at(-1)!
  return { lip: last.clone(), stream }
}

/**
 * 瀑布：山顶溪在崖沿冲出去，先是一段向外的弧（水有速度，离开岩沿时是抛出去的），弧末切线
 * 竖直，接着竖直落进湖里——不再顺着一级级岩带往外"爬"成斜的。
 */
export function waterfallPath(): THREE.Vector3[] {
  const { lip } = fallLip()
  const dx = Math.cos(FALL_BEARING),
    dz = Math.sin(FALL_BEARING)
  const top = lip.y - 0.3
  // 竖直段的位置：从崖沿往外，直到下面的岩面在任何高度都不碰到水柱。
  let out = 1.5
  const clear = (o: number) => {
    for (let y = top - 6; y > LAKE_Y; y -= 1) {
      // 水柱有厚度：往里 1 单位处也不能碰到岩面。
      if (goldenPeakHeight(lip.x + dx * (o - 1), lip.z + dz * (o - 1)) > y - 0.3) return false
    }
    return true
  }
  while (out < 20 && !clear(out)) out += 0.25
  const throwDrop = Math.max(5, out * 1.4)
  const points: THREE.Vector3[] = []
  for (let i = 0; i <= 8; i++) {
    const s = i / 8
    const o = out * (1 - (1 - s) * (1 - s))
    points.push(new THREE.Vector3(lip.x + dx * o, top - throwDrop * s, lip.z + dz * o))
  }
  const bottom = top - throwDrop
  for (let i = 1; i <= 24; i++) {
    const y = THREE.MathUtils.lerp(bottom, LAKE_Y + 0.2, i / 24)
    points.push(new THREE.Vector3(lip.x + dx * out, y, lip.z + dz * out))
  }
  return points
}

export function westPortalFace(): [number, number] {
  const portal = TUNNELS.find((t) => t.id === 'west')!
  return [portal.portal[0] - portal.inward[0] * 0.6, portal.portal[1] - portal.inward[1] * 0.6]
}
export { DOME }
