import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { CarnivalPreviewMotion } from './carnivalPreviewAnimation'

/** Three vertex-coloured batches: gown/body and two independently posed arms. */
export function createFlowerPrincess() {
  const root = new THREE.Group()
  root.name = 'flower-princess'
  root.position.set(0, 1.19, 1.25)
  const body = new THREE.Group()
  body.name = 'princess-performance'
  root.add(body)
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 })
  const geometries: THREE.BufferGeometry[] = []
  const skin = 0xffd2b4,
    gown = 0xbba0e1,
    trim = 0xf5c0dd,
    hair = 0xead39a,
    gold = 0xffcf76
  const batch = (
    parent: THREE.Object3D,
    build: (
      add: (g: THREE.BufferGeometry, c: number, x: number, y: number, z: number) => void,
    ) => void,
  ) => {
    const pieces: THREE.BufferGeometry[] = []
    build((source, color, x, y, z) => {
      const g = source.index ? source.toNonIndexed() : source.clone()
      source.dispose()
      g.deleteAttribute('uv')
      g.translate(x, y, z)
      const rgb = new THREE.Color(color),
        colors = new Float32Array(g.getAttribute('position').count * 3)
      for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i)
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      pieces.push(g)
    })
    const geometry = mergeGeometries(pieces)!
    pieces.forEach((g) => g.dispose())
    geometries.push(geometry)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.receiveShadow = true
    parent.add(mesh)
  }
  const sphere = (x: number, y: number, z: number) =>
    new THREE.SphereGeometry(1, 6, 4).scale(x, y, z)
  batch(body, (add) => {
    const skirt = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0, 0.02),
        new THREE.Vector2(0.49, 0.03),
        new THREE.Vector2(0.51, 0.14),
        new THREE.Vector2(0.39, 0.43),
        new THREE.Vector2(0.28, 0.8),
        new THREE.Vector2(0.17, 1.03),
      ],
      20,
    )
    add(skirt, gown, 0, 0, 0)
    // Long, fitted petal panels run into the hem rather than floating on the skirt.
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3
      const panel = new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.5, 0.035),
          new THREE.Vector2(0.515, 0.14),
          new THREE.Vector2(0.395, 0.43),
          new THREE.Vector2(0.285, 0.8),
          new THREE.Vector2(0.175, 1.03),
        ],
        3,
        a,
        0.18,
      )
      add(panel, trim, 0, 0, 0)
    }
    add(new THREE.CylinderGeometry(0.21, 0.15, 0.4, 12), gown, 0, 1.17, 0)
    add(sphere(0.225, 0.045, 0.145), trim, 0, 1.36, 0)
    add(new THREE.CylinderGeometry(0.063, 0.075, 0.17, 8), skin, 0, 1.45, 0)
    // Smooth oval face, tapered jaw, swept blonde hair and a side braid.
    add(sphere(0.192, 0.245, 0.17), hair, 0, 1.74, -0.035)
    const face = new THREE.SphereGeometry(1, 16, 10)
    const positions = face.getAttribute('position')
    for (let i = 0; i < positions.count; i++) {
      const y = positions.getY(i)
      positions.setXYZ(
        i,
        positions.getX(i) * 0.168 * (y < 0 ? 1 + y * 0.23 : 1),
        y * 0.218,
        positions.getZ(i) * 0.148,
      )
    }
    face.computeVertexNormals()
    add(face, skin, 0, 1.715, 0.065)
    add(sphere(0.165, 0.065, 0.12).rotateZ(0.2), hair, -0.025, 1.9, 0.045)
    for (let i = 0; i < 4; i++) {
      add(
        sphere(0.052 - i * 0.006, 0.064, 0.049),
        hair,
        0.155 + Math.sin(i * 1.6) * 0.015,
        1.67 - i * 0.09,
        0.035 + i * 0.025,
      )
    }
    for (const side of [-1, 1]) {
      add(sphere(0.037, 0.025, 0.012).rotateZ(side * 0.12), 0xfffaf5, side * 0.064, 1.758, 0.201)
      add(sphere(0.017, 0.022, 0.009), 0x547da1, side * 0.063, 1.757, 0.213)
      add(sphere(0.009, 0.015, 0.006), 0x302a46, side * 0.063, 1.757, 0.221)
      add(sphere(0.033, 0.006, 0.008).rotateZ(side * 0.16), 0x9c784d, side * 0.065, 1.802, 0.197)
    }
    add(sphere(0.018, 0.029, 0.023), skin, 0, 1.704, 0.213)
    add(sphere(0.027, 0.021, 0.008), 0xb6647b, 0, 1.655, 0.205)
    add(sphere(0.016, 0.011, 0.005), 0x713e59, 0, 1.657, 0.213)
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * 0.075
      add(new THREE.ConeGeometry(0.04, 0.1 + (2 - Math.abs(i - 2)) * 0.025, 5), gold, x, 1.98, 0.08)
    }
    add(sphere(0.045, 0.055, 0.025), trim, 0, 1.99, 0.11)
    add(sphere(0.07, 0.055, 0.035), gold, 0, 1.03, 0.16)
  })
  const left = new THREE.Group(),
    right = new THREE.Group()
  left.name = 'princess-greeting-arm'
  right.name = 'princess-singing-arm'
  left.position.set(-0.22, 1.33, 0)
  right.position.set(0.22, 1.33, 0)
  body.add(left, right)
  // Both segments share the exact elbow endpoint. Joint caps overlap the
  // tapered tubes, so every pose stays connected without detached hands.
  const arm = (parent: THREE.Group, elbow: THREE.Vector3, wrist: THREE.Vector3, mic: boolean) => {
    batch(parent, (add) => {
      const shoulder = new THREE.Vector3()
      const segment = (a: THREE.Vector3, b: THREE.Vector3, radiusA: number, radiusB: number) => {
        const direction = b.clone().sub(a)
        const geometry = new THREE.CylinderGeometry(radiusB, radiusA, direction.length(), 8)
        geometry.applyQuaternion(
          new THREE.Quaternion().setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            direction.normalize(),
          ),
        )
        const centre = a.clone().add(b).multiplyScalar(0.5)
        add(geometry, skin, centre.x, centre.y, centre.z)
      }
      add(sphere(0.085, 0.095, 0.085), trim, 0, 0, 0)
      segment(shoulder, elbow, 0.047, 0.039)
      add(sphere(0.041, 0.041, 0.041), skin, elbow.x, elbow.y, elbow.z)
      segment(elbow, wrist, 0.039, 0.028)
      const handDirection = wrist.clone().sub(elbow).normalize()
      const hand = wrist.clone().addScaledVector(handDirection, 0.035)
      const palm = sphere(0.04, 0.066, 0.029)
      palm.applyQuaternion(
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), handDirection),
      )
      add(palm, skin, hand.x, hand.y, hand.z)
      if (mic) {
        add(
          new THREE.CylinderGeometry(0.023, 0.023, 0.16, 8),
          gold,
          hand.x,
          hand.y + 0.055,
          hand.z + 0.02,
        )
        add(sphere(0.043, 0.048, 0.043), 0x5b506c, hand.x, hand.y + 0.15, hand.z + 0.02)
      }
    })
  }
  arm(left, new THREE.Vector3(0, -0.27, 0), new THREE.Vector3(0, -0.49, 0.12), false)
  arm(right, new THREE.Vector3(0.055, -0.24, 0.04), new THREE.Vector3(-0.1, 0.035, 0.16), true)
  const motions: CarnivalPreviewMotion[] = [
    { kind: 'princess-body', object: body },
    { kind: 'princess-greeting', object: left },
    { kind: 'princess-singing', object: right },
  ]
  return { root, geometries, material, motions }
}
