import * as THREE from 'three'
import { OBB } from 'three/addons/math/OBB.js'
import { MapGrid, type GridCoordinate } from '../../domain/world/MapGrid'
import { ParadePath } from '../../domain/parade/ParadePath'
import { paradeCellKey } from '../../domain/parade/ParadeRoute'
type Bounds = { min: number[]; max: number[] }
export function boxFromBounds(value: Bounds) {
  return new THREE.Box3(
    new THREE.Vector3().fromArray(value.min),
    new THREE.Vector3().fromArray(value.max),
  )
}
/** Conservative launch clearance against visible built geometry; markers are not obstacles.
 * Triangle boxes use spatial bins, so route sampling does not rescan the whole park. */
export function findParadeClearanceProblems(
  model: THREE.Group,
  path: ParadePath,
  grid: MapGrid,
  scene: THREE.Scene,
  groundY: number,
): GridCoordinate[] {
  const bins = new Map<string, THREE.Box3[]>()
  const owners = new Map<THREE.Box3, string>()
  const blockedNames = new Set<string>()
  const binKeys = (box: THREE.Box3) => {
    const keys: string[] = []
    for (
      let x = Math.floor(box.min.x / grid.cellSize);
      x <= Math.floor(box.max.x / grid.cellSize);
      x++
    )
      for (
        let z = Math.floor(box.min.z / grid.cellSize);
        z <= Math.floor(box.max.z / grid.cellSize);
        z++
      )
        keys.push(`${x}:${z}`)
    return keys
  }
  const vertex = new THREE.Vector3(),
    instanceMatrix = new THREE.Matrix4(),
    matrix = new THREE.Matrix4()
  scene.updateMatrixWorld(true)
  for (const root of scene.children.filter(
    (o) => o.name.startsWith('Facility ') || o.name.startsWith('Decoration '),
  ))
    root.traverseVisible((object) => {
      if (!(object instanceof THREE.Mesh)) return
      for (let parent: THREE.Object3D | null = object; parent; parent = parent.parent)
        if (parent.name === 'Facility Entrance') return
      const geometry = object.geometry,
        positions = geometry.getAttribute('position'),
        index = geometry.index
      if (!positions) return
      const count = object instanceof THREE.InstancedMesh ? object.count : 1
      for (let instance = 0; instance < count; instance++) {
        matrix.copy(object.matrixWorld)
        if (object instanceof THREE.InstancedMesh) {
          object.getMatrixAt(instance, instanceMatrix)
          matrix.multiply(instanceMatrix)
        }
        for (let i = 0; i < (index?.count ?? positions.count); i += 3) {
          const box = new THREE.Box3()
          for (let j = 0; j < 3; j++)
            box.expandByPoint(
              vertex
                .fromBufferAttribute(positions, index ? index.getX(i + j) : i + j)
                .applyMatrix4(matrix),
            )
          owners.set(box, root.name)
          for (const key of binKeys(box)) {
            const bucket = bins.get(key) ?? []
            bucket.push(box)
            bins.set(key, bucket)
          }
        }
      }
    })
  const bounds = ['paradeChassisBounds', 'paradeCoachBounds'].map((key) =>
    boxFromBounds(model.userData[key] as Bounds),
  )
  const problems = new Map<string, GridCoordinate>(),
    rotation = new THREE.Matrix3(),
    transform = new THREE.Matrix4()
  for (let distance = 0; distance < path.length; distance += 0.02) {
    const pose = path.sample(distance)
    transform.makeRotationY(pose.angle)
    rotation.setFromMatrix4(transform)
    transform.setPosition(pose.x, groundY + 0.115, pose.z)
    for (const box of bounds) {
      const center = box.getCenter(new THREE.Vector3()).applyMatrix4(transform)
      // Bound translation plus corner rotation between samples (nearest sample is at most .01 away).
      const sweepRadius = Math.hypot(
        Math.max(Math.abs(box.min.x), Math.abs(box.max.x)),
        Math.max(Math.abs(box.min.z), Math.abs(box.max.z)),
      )
      const padding = 0.01 * (1 + sweepRadius / (grid.cellSize * 0.4)) + 0.002
      const half = box
        .getSize(new THREE.Vector3())
        .multiplyScalar(0.5)
        .add(new THREE.Vector3(padding, 0, padding))
      const obb = new OBB(center, half, rotation)
      const broad = box
        .clone()
        .expandByVector(new THREE.Vector3(padding, 0, padding))
        .applyMatrix4(transform)
      const candidates = new Set(binKeys(broad).flatMap((key) => bins.get(key) ?? []))
      const obstacle = [...candidates].find((obstacle) => obb.intersectsBox3(obstacle))
      if (obstacle) {
        blockedNames.add(owners.get(obstacle)!)
        const cell = grid.worldToGrid(pose)
        if (cell) problems.set(paradeCellKey(cell), cell)
        break
      }
    }
  }
  model.userData.clearanceBlockedBy = [...blockedNames]
  return [...problems.values()]
}
