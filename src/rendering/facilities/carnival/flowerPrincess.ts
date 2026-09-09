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
    hair = 0x643b32,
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
    new THREE.SphereGeometry(1, 8, 5).scale(x, y, z)
  batch(body, (add) => {
    const skirt = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0, 0.02),
        new THREE.Vector2(0.55, 0.03),
        new THREE.Vector2(0.58, 0.14),
        new THREE.Vector2(0.46, 0.43),
        new THREE.Vector2(0.28, 0.8),
        new THREE.Vector2(0.17, 1.03),
      ],
      20,
    )
    add(skirt, gown, 0, 0, 0)
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5
      add(sphere(0.09, 0.31, 0.04).rotateY(a), trim, Math.sin(a) * 0.41, 0.35, Math.cos(a) * 0.41)
    }
    add(new THREE.CylinderGeometry(0.22, 0.15, 0.4, 12), gown, 0, 1.17, 0)
    add(sphere(0.23, 0.075, 0.14), trim, 0, 1.37, 0)
    add(new THREE.CylinderGeometry(0.075, 0.08, 0.15, 8), skin, 0, 1.46, 0)
    add(sphere(0.22, 0.28, 0.2), hair, 0, 1.73, -0.05)
    add(sphere(0.185, 0.22, 0.17), skin, 0, 1.71, 0.06)
    for (const side of [-1, 1]) {
      add(sphere(0.09, 0.29, 0.1), hair, side * 0.18, 1.55, -0.09)
      add(sphere(0.02, 0.028, 0.012), 0x322c43, side * 0.068, 1.76, 0.221)
      add(sphere(0.04, 0.022, 0.012), 0xef9a9c, side * 0.115, 1.66, 0.204)
    }
    // Open singing mouth and gold flower coronet; no existing character costume.
    add(sphere(0.029, 0.038, 0.012), 0xa14c66, 0, 1.635, 0.226)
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
  batch(left, (add) => {
    add(sphere(0.105, 0.115, 0.11), trim, 0, 0, 0)
    add(new THREE.CylinderGeometry(0.048, 0.043, 0.31, 8), skin, 0, -0.2, 0)
    add(new THREE.CylinderGeometry(0.043, 0.033, 0.26, 8).rotateX(-0.6), skin, 0, -0.44, 0.07)
    add(sphere(0.048, 0.067, 0.034), skin, 0, -0.55, 0.145)
  })
  batch(right, (add) => {
    add(sphere(0.105, 0.115, 0.11), trim, 0, 0, 0)
    add(new THREE.CylinderGeometry(0.048, 0.043, 0.25, 8).rotateZ(-0.4), skin, 0.045, -0.16, 0)
    add(new THREE.CylinderGeometry(0.04, 0.033, 0.32, 8).rotateZ(-0.55), skin, 0.01, -0.11, 0.12)
    add(sphere(0.048, 0.055, 0.04), skin, -0.07, 0.035, 0.15)
    add(new THREE.CylinderGeometry(0.025, 0.025, 0.19, 8), gold, -0.07, 0.13, 0.15)
    add(sphere(0.055, 0.06, 0.055), 0x5b506c, -0.07, 0.25, 0.15)
  })
  const motions: CarnivalPreviewMotion[] = [
    { kind: 'princess-body', object: body },
    { kind: 'princess-greeting', object: left },
    { kind: 'princess-singing', object: right },
  ]
  return { root, geometries, material, motions }
}
