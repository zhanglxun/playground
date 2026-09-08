import * as THREE from 'three'

/** World-space footprint dimensions. Entrance is relative to the footprint centre,
 * derived by the caller from FacilityDefinition.entranceOffset, never screen direction. */
export interface CarnivalModelLayoutInput {
  worldWidth: number
  worldDepth: number
  entranceLocal?: { x: number; z: number }
}

export interface CarnivalModelLayout {
  /** Authoring frame only; placement rotation remains on the returned model root. */
  matrix: THREE.Matrix4
  scale: THREE.Vector3
  angle: number
  front: THREE.Vector3
  entranceLocal: THREE.Vector3 | null
}

export function resolveCarnivalModelLayout(
  nominalWidth: number,
  nominalDepth: number,
  input: CarnivalModelLayoutInput,
): CarnivalModelLayout {
  const { worldWidth, worldDepth, entranceLocal } = input
  if (
    ![nominalWidth, nominalDepth, worldWidth, worldDepth].every(
      (value) => Number.isFinite(value) && value > 0,
    )
  )
    throw new RangeError('模型占地宽深必须是有限正数')
  let angle = 0
  if (entranceLocal) {
    const { x, z } = entranceLocal
    if (!Number.isFinite(x) || !Number.isFinite(z)) throw new RangeError('入口坐标必须是有限数')
    const outsideX = Math.abs(x) > worldWidth / 2
    const outsideZ = Math.abs(z) > worldDepth / 2
    if (!outsideX && !outsideZ) throw new RangeError('设施入口必须位于占地边界之外')
    // A corner approach sees the opening diagonally; an off-centre road cell on
    // one edge still uses that edge's normal, rather than turning the whole facade.
    angle = Math.atan2(outsideX ? Math.sign(x) : 0, outsideZ ? Math.sign(z) : 0)
  }
  const c = Math.abs(Math.cos(angle)),
    s = Math.abs(Math.sin(angle))
  const width = nominalWidth * c + nominalDepth * s
  const depth = nominalDepth * c + nominalWidth * s
  const matrix = new THREE.Matrix4()
    .makeScale(worldWidth / width, 1, worldDepth / depth)
    .multiply(new THREE.Matrix4().makeRotationY(angle))
  return {
    matrix,
    scale: new THREE.Vector3(worldWidth / width, 1, worldDepth / depth),
    angle,
    front: new THREE.Vector3(0, 0, 1).transformDirection(matrix),
    entranceLocal: entranceLocal ? new THREE.Vector3(entranceLocal.x, 0, entranceLocal.z) : null,
  }
}
