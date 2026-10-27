import * as THREE from 'three'
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js'

/**
 * 低多边形资产的装配上下文——**珊瑚秘湾那套"精致"的来源**。
 *
 * 珊瑚秘湾之所以能"每块屋瓦、每根栏杆都单独摆"却不爆预算，靠的不是堆面数，是这套东西：
 *
 * - **共享几何原语**（box / round / cylinder / tube / ring / leaf / rock …）：一套拼出全部资产。
 * - **实例化批次**：按「几何 + 材质」聚批，几千个小件只出几次绘制。
 * - **接地锚点** {@link LowPolyModelContext.onGround}：资产按地形高度落位，不写死 y。
 * - **统一释放**：几何 / 材质 / 贴图三个 Set 全程登记，`dispose()` 一次清干净。
 *
 * 原本整个类锁在 `coralCove/coveGeometry.ts` 里，唯一与主题绑定的只有 `updateGrounding()`
 * 里写死的 `islandHeight()`。翡翠孤峰要用同一套工艺，就把高度采样改成构造参数提到这里；
 * 珊瑚秘湾保留一个绑好自己高度场的薄壳，调用方一行都不用改。
 */

export function bushLeafGeometry(): THREE.BufferGeometry {
  const g = leafGeometry(6, false),
    p = g.attributes.position!
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i),
      ridge = i % 3 === 1 ? 0.045 : 0
    p.setY(i, Math.sin(t * Math.PI) * 0.36 - t * t * 0.06 + ridge)
  }
  g.computeVertexNormals()
  return g
}

export function leafGeometry(n = 20, notched = true): THREE.BufferGeometry {
  const p: number[] = [],
    indices: number[] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const width = Math.sin(Math.PI * t) * 0.14 * (notched && i % 2 ? 0.73 : 1)
    const y = Math.sin(t * Math.PI) * 0.18 - t * t * 0.28
    p.push(t, y - 0.03, -width, t, y, 0, t, y - 0.03, width)
    if (i < n) {
      const a = i * 3
      indices.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

type Placement = {
  matrix: THREE.Matrix4
  color: THREE.Color
  anchor?: readonly [number, number, number]
}
export type Vec3 = readonly [number, number, number]

/** Batches remain inside each editable landmark. All resources belong to this world. */
export class LowPolyModelContext {
  readonly geometries = new Set<THREE.BufferGeometry>()
  readonly materials = new Set<THREE.Material>()
  readonly textures = new Set<THREE.Texture>()
  readonly box = this.geometry(new THREE.BoxGeometry(1, 1, 1))
  readonly sphere = this.geometry(new THREE.IcosahedronGeometry(1, 1))
  readonly round = this.geometry(new THREE.SphereGeometry(1, 8, 6))
  readonly cylinder = this.geometry(new THREE.CylinderGeometry(0.8, 1, 1, 8))
  readonly tube = this.geometry(new THREE.CylinderGeometry(0.72, 1, 1, 12, 1, true))
  readonly ring = this.geometry(new THREE.TorusGeometry(1, 0.12, 5, 16))
  readonly leaf = this.geometry(leafGeometry(14))
  readonly shrubLeaf = this.geometry(leafGeometry(6, false))
  readonly reefLobe = this.geometry(new THREE.SphereGeometry(1, 5, 4))
  readonly reefRim = this.geometry(new THREE.TorusGeometry(1, 0.1, 4, 12))
  readonly gardenLeaf = this.geometry(bushLeafGeometry())
  readonly rock = this.geometry(
    new ConvexGeometry(
      [
        [-0.8, -0.6, -0.6],
        [0.6, -0.6, -0.8],
        [0.95, -0.5, 0.35],
        [0.4, -0.55, 0.85],
        [-0.7, -0.55, 0.7],
        [-1, -0.1, 0],
        [-0.65, 0.5, -0.5],
        [0.35, 0.85, -0.55],
        [0.72, 0.5, 0.25],
        [0.2, 0.65, 0.6],
        [-0.6, 0.35, 0.5],
      ].map((p) => new THREE.Vector3(...(p as [number, number, number]))),
    ),
  )
  readonly solid = this.material(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.87 }),
  )
  readonly foliage = this.material(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, side: THREE.DoubleSide }),
  )
  readonly glow = this.material(
    new THREE.MeshStandardMaterial({
      color: 0xffe4ae,
      emissive: 0xffbb67,
      emissiveIntensity: 0.75,
      roughness: 0.8,
    }),
  )
  private batches = new Map<
    THREE.Object3D,
    Map<string, { geometry: THREE.BufferGeometry; material: THREE.Material; entries: Placement[] }>
  >()
  private groundAnchor: readonly [number, number, number] | undefined
  private groundedBatches: {
    root: THREE.Object3D
    mesh: THREE.InstancedMesh
    entries: Placement[]
    signature: string
  }[] = []

  /**
   * @param sampleHeight 地形高度采样器。`onGround()` 落位的资产用它对齐地面——
   *   这是这个类**唯一**与具体主题相关的地方，所以做成构造参数而不是 import。
   */
  constructor(private readonly sampleHeight: (x: number, z: number) => number) {
    this.sphere.computeVertexNormals()
  }

  /** Generate invariant local geometry; projection is identical live and after a layout reload. */
  onGround(x: number, z: number, build: () => void, maximumHeight = Infinity): void {
    const previous = this.groundAnchor
    this.groundAnchor = [x, z, maximumHeight]
    try {
      build()
    } finally {
      this.groundAnchor = previous
    }
  }

  updateGrounding(): void {
    const anchor = new THREE.Vector3(),
      inverse = new THREE.Matrix4(),
      matrix = new THREE.Matrix4()
    for (const batch of this.groundedBatches) {
      batch.root.updateWorldMatrix(true, false)
      const signature = batch.root.matrixWorld.elements.join(',')
      if (signature === batch.signature) continue
      batch.signature = signature
      inverse.copy(batch.root.matrixWorld).invert()
      batch.entries.forEach((entry, i) => {
        matrix.copy(entry.matrix)
        if (entry.anchor) {
          anchor.set(entry.anchor[0], 0, entry.anchor[1]).applyMatrix4(batch.root.matrixWorld)
          const height = this.sampleHeight(anchor.x, anchor.z)
          anchor.y = height + batch.root.position.y
          anchor.applyMatrix4(inverse)
          // Shallow reef patches shrink as a whole around their anchor, instead
          // of coral tips protruding through the water or being sunk into sand.
          const verticalScale = Math.hypot(...batch.root.matrixWorld.elements.slice(4, 7))
          const depthScale = Number.isFinite(entry.anchor[2])
            ? THREE.MathUtils.clamp((-height - 0.12) / (1.5 * verticalScale), 0, 1)
            : 1
          matrix.scale(new THREE.Vector3(depthScale, depthScale, depthScale))
          matrix.elements[12] =
            entry.anchor[0] + (entry.matrix.elements[12]! - entry.anchor[0]) * depthScale
          matrix.elements[13] = entry.matrix.elements[13]! * depthScale + anchor.y
          matrix.elements[14] =
            entry.anchor[1] + (entry.matrix.elements[14]! - entry.anchor[1]) * depthScale
          if (height > entry.anchor[2]) matrix.scale(new THREE.Vector3(0, 0, 0))
        }
        batch.mesh.setMatrixAt(i, matrix)
      })
      batch.mesh.instanceMatrix.needsUpdate = true
      batch.mesh.computeBoundingSphere()
    }
  }

  geometry<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.add(g)
    return g
  }
  material<T extends THREE.Material>(m: T): T {
    this.materials.add(m)
    return m
  }
  add(
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    color: number,
    position: Vec3,
    scale: Vec3 = [1, 1, 1],
    rotation: Vec3 = [0, 0, 0],
    material: THREE.Material = this.solid,
  ): void {
    let batches = this.batches.get(parent)
    if (!batches) {
      batches = new Map()
      this.batches.set(parent, batches)
    }
    const key = `${geometry.uuid}:${material.uuid}`
    let batch = batches.get(key)
    if (!batch) {
      batch = { geometry, material, entries: [] }
      batches.set(key, batch)
    }
    batch.entries.push({
      matrix: new THREE.Matrix4().compose(
        new THREE.Vector3(...position),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
        new THREE.Vector3(...scale),
      ),
      color: new THREE.Color(color),
      anchor: this.groundAnchor,
    })
  }
  /**
   * 两点之间一根柱体。
   *
   * `geometry` 可以换成更低分辨率的柱体：默认的 `cylinder` 是 8 边带端盖（32 面），
   * 树干、枝条这类一根接一根的东西用它，面数会成倍堆起来——实测棕榈+山林+珊瑚枝
   * 一共约 2,100 根，光柱体就 68,000 面。
   */
  beam(
    parent: THREE.Object3D,
    start: Vec3,
    end: Vec3,
    radius: number,
    color: number,
    geometry: THREE.BufferGeometry = this.cylinder,
  ): void {
    const a = new THREE.Vector3(...start),
      b = new THREE.Vector3(...end)
    const d = b.clone().sub(a)
    const e = new THREE.Euler().setFromQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()),
    )
    this.add(
      parent,
      geometry,
      color,
      a.add(b).multiplyScalar(0.5).toArray(),
      [radius, d.length(), radius],
      [e.x, e.y, e.z],
    )
  }
  /**
   * 把 `from` 里还没 `flush()` 的零件并进祖先 `into` 的批次：位置、朝向、接地锚点都换算到
   * `into` 的局部坐标。子组照样可以用来摆东西（码头要转个角度、小屋要缩小），但不再
   * 各自多出一套绘制——珊瑚群岛一座岛摆了七八个子组，不并的话光布景就吃满 120 次绘制。
   *
   * 接地零件要求 `from` 只绕 y 轴转、不在 y 方向平移（接地高度按 `into` 重新采样）。
   * 不是实例化批次的子对象（比如门牌的画布贴图）留在 `from` 里不动。
   */
  absorb(from: THREE.Object3D, into: THREE.Object3D): void {
    const source = this.batches.get(from)
    if (!source || from === into) return
    from.updateWorldMatrix(true, false)
    into.updateWorldMatrix(true, false)
    const relative = into.matrixWorld.clone().invert().multiply(from.matrixWorld)
    const point = new THREE.Vector3()
    let target = this.batches.get(into)
    if (!target) {
      target = new Map()
      this.batches.set(into, target)
    }
    for (const [key, batch] of source) {
      for (const entry of batch.entries) {
        entry.matrix.premultiply(relative)
        if (entry.anchor) {
          point.set(entry.anchor[0], 0, entry.anchor[1]).applyMatrix4(relative)
          entry.anchor = [point.x, point.z, entry.anchor[2]]
        }
      }
      const existing = target.get(key)
      if (existing) existing.entries.push(...batch.entries)
      else target.set(key, batch)
    }
    this.batches.delete(from)
  }
  flush(): void {
    for (const [parent, batches] of this.batches)
      for (const batch of batches.values()) {
        const mesh = new THREE.InstancedMesh(batch.geometry, batch.material, batch.entries.length)
        batch.entries.forEach((entry, i) => {
          mesh.setMatrixAt(i, entry.matrix)
          mesh.setColorAt(i, entry.color)
        })
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.computeBoundingSphere()
        parent.add(mesh)
        if (batch.entries.some((entry) => entry.anchor))
          this.groundedBatches.push({ root: parent, mesh, entries: batch.entries, signature: '' })
      }
    this.batches.clear()
    this.updateGrounding()
  }
  dispose(): void {
    this.geometries.forEach((g) => g.dispose())
    this.materials.forEach((m) => m.dispose())
    this.textures.forEach((t) => t.dispose())
    this.batches.clear()
    this.groundedBatches.length = 0
  }
}
