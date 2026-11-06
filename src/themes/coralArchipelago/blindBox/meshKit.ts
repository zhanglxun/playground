import * as THREE from 'three'

/**
 * 顶点色低模的小工具（规划 1.15.0）：玩具、货轮、集装箱都用它拼。输出**不带索引、只有
 * position + color** 的几何体，配 `flatShading` 的顶点色材质（法线由着色器按面算），所以
 * 能整块并进一张动态网格里、逐帧改顶点（`freighterVisuals.ts`），不用管法线。
 */
export type V3 = readonly [number, number, number]

export class MeshKit {
  readonly positions: number[] = []
  readonly colors: number[] = []
  private readonly matrix = new THREE.Matrix4()
  private readonly v = new THREE.Vector3()
  private readonly color = new THREE.Color()

  get triangles(): number {
    return this.positions.length / 9
  }

  /** 接下来加的零件都先套上这个变换（局部 → 父级）。 */
  push(position: V3, rotation: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]): Matrix4Handle {
    const previous = this.matrix.clone()
    const next = new THREE.Matrix4().compose(
      new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
      new THREE.Vector3(...scale),
    )
    this.matrix.multiply(next)
    return { pop: () => this.matrix.copy(previous) }
  }

  /** 在一个局部变换里加零件。 */
  group(position: V3, rotation: V3, build: () => void, scale: V3 = [1, 1, 1]): void {
    const handle = this.push(position, rotation, scale)
    try {
      build()
    } finally {
      handle.pop()
    }
  }

  private vertex(p: V3, color: THREE.Color): void {
    this.v.set(p[0], p[1], p[2]).applyMatrix4(this.matrix)
    this.positions.push(this.v.x, this.v.y, this.v.z)
    this.colors.push(color.r, color.g, color.b)
  }

  tri(a: V3, b: V3, c: V3, color: string | THREE.Color): void {
    const tint = typeof color === 'string' ? this.color.set(color) : color
    this.vertex(a, tint)
    this.vertex(b, tint)
    this.vertex(c, tint)
  }

  /** 四边形（逆时针朝外）。 */
  quad(a: V3, b: V3, c: V3, d: V3, color: string | THREE.Color): void {
    const tint = typeof color === 'string' ? new THREE.Color(color) : color
    this.tri(a, b, c, tint)
    this.tri(a, c, d, tint)
  }

  /**
   * 方块：`skip` 里的面不画（看不见的底面、贴着别的零件的面），省面数。
   * 面名：`top` +y、`bottom` -y、`front` +z、`back` -z、`right` +x、`left` -x。
   */
  box(
    center: V3,
    size: V3,
    color: string,
    options: { rotation?: V3; skip?: readonly BoxFace[]; top?: string; side?: string } = {},
  ): void {
    const [w, h, d] = [size[0] / 2, size[1] / 2, size[2] / 2]
    const skip = new Set(options.skip ?? [])
    this.group(center, options.rotation ?? [0, 0, 0], () => {
      const top = options.top ?? color,
        side = options.side ?? color
      if (!skip.has('top')) this.quad([-w, h, d], [w, h, d], [w, h, -d], [-w, h, -d], top)
      if (!skip.has('bottom')) this.quad([-w, -h, -d], [w, -h, -d], [w, -h, d], [-w, -h, d], color)
      if (!skip.has('front')) this.quad([-w, -h, d], [w, -h, d], [w, h, d], [-w, h, d], color)
      if (!skip.has('back')) this.quad([w, -h, -d], [-w, -h, -d], [-w, h, -d], [w, h, -d], color)
      if (!skip.has('right')) this.quad([w, -h, d], [w, -h, -d], [w, h, -d], [w, h, d], side)
      if (!skip.has('left')) this.quad([-w, -h, -d], [-w, -h, d], [-w, h, d], [-w, h, -d], side)
    })
  }

  /** 沿 y 轴的柱体（`top` < `bottom` 半径就是锥台）；`axis` 把它转到 x 或 z 方向。 */
  cylinder(
    center: V3,
    radiusTop: number,
    radiusBottom: number,
    height: number,
    sides: number,
    color: string,
    options: { axis?: 'x' | 'y' | 'z'; cap?: string | null; bottomCap?: boolean } = {},
  ): void {
    const rotation: V3 =
      options.axis === 'x' ? [0, 0, -Math.PI / 2] : options.axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0]
    this.group(center, rotation, () => {
      const h = height / 2
      for (let i = 0; i < sides; i++) {
        const a0 = (i / sides) * Math.PI * 2,
          a1 = ((i + 1) / sides) * Math.PI * 2
        const p = (a: number, r: number, y: number): V3 => [Math.sin(a) * r, y, Math.cos(a) * r]
        this.quad(p(a0, radiusBottom, -h), p(a1, radiusBottom, -h), p(a1, radiusTop, h), p(a0, radiusTop, h), color)
        if (options.cap !== null && radiusTop > 0)
          this.tri([0, h, 0], p(a0, radiusTop, h), p(a1, radiusTop, h), options.cap ?? color)
        if (options.bottomCap && radiusBottom > 0)
          this.tri([0, -h, 0], p(a1, radiusBottom, -h), p(a0, radiusBottom, -h), color)
      }
    })
  }

  /** 椭球：`radii` 三个方向的半径，经纬各 `rings` / `segments` 段。 */
  sphere(center: V3, radii: V3, color: string, rings = 4, segments = 8, rotation: V3 = [0, 0, 0]): void {
    this.group(center, rotation, () => {
      const point = (ring: number, segment: number): V3 => {
        const theta = (ring / rings) * Math.PI
        const phi = (segment / segments) * Math.PI * 2
        return [
          Math.sin(theta) * Math.sin(phi) * radii[0],
          Math.cos(theta) * radii[1],
          Math.sin(theta) * Math.cos(phi) * radii[2],
        ]
      }
      for (let r = 0; r < rings; r++)
        for (let s = 0; s < segments; s++) {
          const a = point(r, s),
            b = point(r + 1, s),
            c = point(r + 1, s + 1),
            d = point(r, s + 1)
          if (r === 0) this.tri(a, b, c, color)
          else if (r === rings - 1) this.tri(a, b, d, color)
          else this.quad(a, b, c, d, color)
        }
    })
  }

  /** 三棱柱（楔子）：横截面是三角形 `profile`（x, y），沿 z 拉出 `depth`。 */
  prism(center: V3, profile: readonly (readonly [number, number])[], depth: number, color: string, rotation: V3 = [0, 0, 0]): void {
    this.group(center, rotation, () => {
      const d = depth / 2
      const n = profile.length
      for (let i = 1; i < n - 1; i++) {
        this.tri([profile[0]![0], profile[0]![1], d], [profile[i]![0], profile[i]![1], d], [profile[i + 1]![0], profile[i + 1]![1], d], color)
        this.tri([profile[0]![0], profile[0]![1], -d], [profile[i + 1]![0], profile[i + 1]![1], -d], [profile[i]![0], profile[i]![1], -d], color)
      }
      for (let i = 0; i < n; i++) {
        const a = profile[i]!,
          b = profile[(i + 1) % n]!
        this.quad([a[0], a[1], d], [a[0], a[1], -d], [b[0], b[1], -d], [b[0], b[1], d], color)
      }
    })
  }

  /** 把另一个工具箱里的三角面全部加进来（套上当前变换）。 */
  append(other: MeshKit): void {
    const tint = new THREE.Color()
    for (let i = 0; i < other.positions.length; i += 3) {
      tint.setRGB(other.colors[i]!, other.colors[i + 1]!, other.colors[i + 2]!)
      this.vertex([other.positions[i]!, other.positions[i + 1]!, other.positions[i + 2]!], tint)
    }
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    return geometry
  }
}

export type BoxFace = 'top' | 'bottom' | 'front' | 'back' | 'right' | 'left'
interface Matrix4Handle {
  pop(): void
}

/** 顶点色材质：玩具、货轮、集装箱共用这一种（平面着色，不需要法线）。 */
export const toyMaterialParameters = {
  vertexColors: true,
  roughness: 0.7,
  flatShading: true,
} as const
