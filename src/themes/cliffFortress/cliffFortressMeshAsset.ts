import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

/**
 * 崖岛要塞的地形网格从 `public/models/` 运行时加载，不进 JS 包。
 *
 * 之前这份网格是 18.9 MB 的 JSON `import`，直接被打进懒加载块（gzip 2.66 MB，构建有大分块
 * 警告）。现在是 1.36 MB 的 glb（gzip 0.50 MB），位置 int16 量化、法线 int8、顶点色 uint8。
 * 生成脚本见 `scripts/build-cliff-fortress-glb.mjs`。
 */
export const CLIFF_MESH_URL = '/models/cliff-fortress.glb'

export interface CliffMeshBatch {
  /** Blender 分组 = 地标编辑粒度；与 `CLIFF_FORTRESS_LANDMARKS` 的 id 对应。 */
  group: string
  /** 决定用哪个 `createCliffMaterial()`；同组同材质合批。 */
  material: string
  geometry: THREE.BufferGeometry
}

/** 单独抽出来是为了让测试 `vi.mock` 掉网络读取，改喂磁盘上的同一个 glb。 */
export async function fetchCliffMeshBuffer(): Promise<ArrayBuffer> {
  const response = await fetch(CLIFF_MESH_URL)
  if (!response.ok) throw new Error(`Cliff mesh ${response.status} at ${CLIFF_MESH_URL}`)
  return response.arrayBuffer()
}

export async function loadCliffMeshBatches(): Promise<CliffMeshBatch[]> {
  const buffer = await fetchCliffMeshBuffer()
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    new GLTFLoader().parse(buffer, '', resolve, reject)
  })
  const batches: CliffMeshBatch[] = []
  gltf.scene.updateMatrixWorld(true)
  gltf.scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    const { group, material } = object.userData as { group?: string; material?: string }
    if (!group || !material) throw new Error(`Cliff mesh node ${object.name} lost its extras`)
    // 必须先转成 float32 再变换：glb 里位置是 int16、法线/顶点色是归一化整型，
    // `applyMatrix4()` 会把结果 setXYZ 回原数组，直接在整型上做会被截断
    // （量化步长 0.0035 的位置会被截到 1.0 单位的整数格）。
    const geometry = new THREE.BufferGeometry()
    for (const name of ['position', 'normal', 'color'] as const) {
      const source = object.geometry.attributes[name]
      if (!source) throw new Error(`Cliff mesh node ${object.name} lost its ${name} attribute`)
      const values = new Float32Array(source.count * 3)
      for (let i = 0; i < source.count; i++) {
        // `getX/getY/getZ` 会按 `normalized` 反归一化，原始整型不会漏出来。
        values[i * 3] = source.getX(i)
        values[i * 3 + 1] = source.getY(i)
        values[i * 3 + 2] = source.getZ(i)
      }
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, 3))
    }
    geometry.setIndex(Array.from(object.geometry.index!.array))
    // 节点上的缩放是位置量化的解码变换，烘进几何体，这样调用方拿到的就是世界尺度的
    // 纯几何，可以直接挂到地标组下面（地标组自己还要再摆位）。
    geometry.applyMatrix4(object.matrixWorld)
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    batches.push({ group, material, geometry })
  })
  // 解析出来的原始几何/材质不进场景，就地释放。
  gltf.scene.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.geometry.dispose()
      for (const m of Array.isArray(object.material) ? object.material : [object.material])
        m.dispose()
    }
  })
  if (batches.length === 0) throw new Error('Cliff mesh contained no batches')
  return batches
}
