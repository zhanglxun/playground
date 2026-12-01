# 程序化建模与动效 TypeScript 参考片段

以下代码片段面向本项目 `Three.js`（TypeScript `strict`）独立编写，可直接配合 `LowPolyModelContext` 或自定义模型工厂使用。

## 1. 参数放样几何生成（`loftGeometry`）

```ts
import * as THREE from 'three'

export function loftGeometry(
  path: (t: number) => THREE.Vector3,
  radius: (t: number) => number,
  colorAt: (t: number, angle: number, point: THREE.Vector3) => THREE.Color,
  { squash = 1, flat = 0, nt = 24, nr = 14 } = {},
): THREE.BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const upRef = new THREE.Vector3(0, 1, 0)

  for (let i = 0; i <= nt; i += 1) {
    const t = i / nt
    const center = path(t)
    const tangent = path(Math.min(1, t + 0.01))
      .sub(path(Math.max(0, t - 0.01)))
      .normalize()
    const side = new THREE.Vector3().crossVectors(upRef, tangent).normalize()
    const up = new THREE.Vector3().crossVectors(tangent, side).normalize()
    const r = radius(t)

    for (let j = 0; j <= nr; j += 1) {
      const theta = (j / nr) * Math.PI * 2
      const sinTheta = Math.sin(theta)
      const yFactor = sinTheta < 0 ? sinTheta * (1 - flat) : sinTheta
      const point = center
        .clone()
        .addScaledVector(side, Math.cos(theta) * r)
        .addScaledVector(up, yFactor * r * squash)
      positions.push(point.x, point.y, point.z)
      const c = colorAt(t, theta, point)
      colors.push(c.r, c.g, c.b)
    }
  }

  for (let i = 0; i < nt; i += 1) {
    for (let j = 0; j < nr; j += 1) {
      const a = i * (nr + 1) + j
      const b = a + nr + 1
      const c = a + 1
      const d = b + 1
      indices.push(a, c, b, b, c, d)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
```

## 2. 四点采波摇晃姿态（`computeFourPointWavePose`）

```ts
export function computeFourPointWavePose(
  x: number,
  z: number,
  heading: number,
  time: number,
  sampleWaveHeight: (wx: number, wz: number, t: number) => number,
  halfLength: number,
  halfBeam: number,
): { y: number; pitch: number; roll: number } {
  const fx = Math.sin(heading)
  const fz = Math.cos(heading)
  const at = (ahead: number, side: number) =>
    sampleWaveHeight(x + fx * ahead + fz * side, z + fz * ahead - fx * side, time)

  const bow = at(halfLength, 0)
  const stern = at(-halfLength, 0)
  const port = at(0, halfBeam)
  const starboard = at(0, -halfBeam)

  return {
    y: (bow + stern + port + starboard) * 0.25,
    pitch: -Math.atan2(bow - stern, halfLength * 2),
    roll: Math.atan2(port - starboard, halfBeam * 2),
  }
}
```

## 3. 两段关节翼海鸥振翅 / 滑翔姿态

```ts
export interface GullWingPair {
  side: 1 | -1
  shoulder: THREE.Object3D
  elbow: THREE.Object3D
}

export function poseGullWings(wings: readonly GullWingPair[], flapPhase: number, effort: number): void {
  const beat = Math.sin(flapPhase + 0.32 * Math.sin(flapPhase))
  const upstroke = Math.max(0, Math.cos(flapPhase))
  for (const w of wings) {
    const s = w.side
    w.shoulder.rotation.set(
      -0.1 * effort * Math.cos(flapPhase),
      s * (-0.18 + 0.08 * effort * Math.cos(flapPhase)),
      s * (0.14 + effort * 0.52 * beat),
    )
    w.elbow.rotation.set(
      0,
      s * (0.04 + 0.18 * effort * upstroke),
      s * (-0.04 + effort * 0.34 * Math.sin(flapPhase - 0.7)),
    )
  }
}
```
