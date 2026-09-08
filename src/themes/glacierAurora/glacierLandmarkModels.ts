import * as THREE from 'three'

/**
 * Small, self-contained scene landmarks for the playable glacier theme. Their bases sit
 * at local y = 0 so the theme factory can place them directly on its ice shelf.
 */

const snow = 0xedf5f5
const paleIce = 0xdcecf2

function archPath(radius: number, wallHeight: number): THREE.Shape {
  const shape = new THREE.Shape()
  shape.moveTo(-radius, 0)
  shape.lineTo(-radius, wallHeight)
  shape.absarc(0, wallHeight, radius, Math.PI, 0, true)
  shape.lineTo(radius, 0)
  shape.lineTo(-radius, 0)
  return shape
}

function makeEntrance(
  size: number,
  shell: THREE.Material,
  cavity: THREE.Material,
  glow: THREE.Material,
): THREE.Group {
  const group = new THREE.Group()
  const outerRadius = size
  const outerWall = size * 0.72
  const innerRadius = size * 0.57
  const innerWall = outerWall * 0.78
  const portal = archPath(outerRadius, outerWall)
  portal.holes.push(archPath(innerRadius, innerWall))

  const frame = new THREE.Mesh(
    new THREE.ExtrudeGeometry(portal, {
      depth: size * 0.76,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelSize: size * 0.09,
      bevelThickness: size * 0.09,
    }),
    shell,
  )
  frame.castShadow = frame.receiveShadow = true
  group.add(frame)

  // A recessed blue arch retains a visible cavity even when the warm room light
  // is subdued by daytime lighting.
  const dark = new THREE.Mesh(
    new THREE.ShapeGeometry(archPath(innerRadius * 0.94, innerWall)),
    cavity,
  )
  dark.position.z = size * 0.765
  group.add(dark)
  const roomLight = new THREE.Mesh(
    new THREE.ShapeGeometry(archPath(innerRadius * 0.62, innerWall * 0.58)),
    glow,
  )
  roomLight.position.set(0, size * 0.1, size * 0.775)
  group.add(roomLight)
  return group
}

function addDomeSeams(group: THREE.Group, radius: number, seam: THREE.Material): void {
  // Only a few broken, front-facing courses imply ice blocks without turning
  // the domes into a latitude-longitude wireframe.
  for (const [height, start, end] of [
    [radius * 0.43, -1.05, 0.78],
    [radius * 0.68, -0.72, 1.16],
  ] as const) {
    const ringRadius = Math.sqrt(radius * radius - height * height) + 0.025
    const points: THREE.Vector3[] = []
    for (let step = 0; step <= 5; step++) {
      const angle = start + ((end - start) * step) / 5
      points.push(
        new THREE.Vector3(Math.sin(angle) * ringRadius, height, Math.cos(angle) * ringRadius),
      )
    }
    const line = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 5, radius * 0.014, 4, false),
      seam,
    )
    group.add(line)
  }
}

function addDome(
  root: THREE.Group,
  radius: number,
  position: THREE.Vector3,
  facing: number,
  materials: {
    shell: THREE.Material
    seam: THREE.Material
    cavity: THREE.Material
    glow: THREE.Material
  },
): void {
  const hut = new THREE.Group()
  hut.position.copy(position)
  hut.rotation.y = facing
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    materials.shell,
  )
  dome.scale.set(1.04, 0.96, 0.93)
  dome.castShadow = dome.receiveShadow = true
  hut.add(dome)
  hut.add(makeEntrance(radius * 0.34, materials.shell, materials.cavity, materials.glow))
  const entrance = hut.children[1]!
  entrance.position.set(0, 0, radius * 0.84)
  addDomeSeams(hut, radius * 0.985, materials.seam)
  root.add(hut)
}

/** A compact three-dome ice camp, bounded by x ±12 and z ±10. */
export function createIceCamp(): THREE.Group {
  const root = new THREE.Group()
  root.name = '冰穹营地'
  const shell = new THREE.MeshStandardMaterial({ color: snow, roughness: 0.94, flatShading: true })
  const seam = new THREE.MeshStandardMaterial({ color: 0xb8dce7, roughness: 0.88 })
  const cavity = new THREE.MeshStandardMaterial({ color: 0x24536f, roughness: 0.9 })
  const glow = new THREE.MeshStandardMaterial({
    color: 0xed7959,
    emissive: 0xff784d,
    emissiveIntensity: 1.8,
    roughness: 0.55,
  })
  const pole = new THREE.MeshStandardMaterial({ color: 0x657986, roughness: 0.82 })
  const lantern = new THREE.MeshStandardMaterial({
    color: 0xffad70,
    emissive: 0xff8d4e,
    emissiveIntensity: 2,
  })
  const shrub = new THREE.MeshStandardMaterial({ color: 0x83999a, roughness: 1, flatShading: true })
  const materials = { shell, seam, cavity, glow }

  addDome(root, 4, new THREE.Vector3(0.6, 0, 1.6), 0.04, materials)
  addDome(root, 2.5, new THREE.Vector3(-5.6, 0, -3.6), -0.52, materials)
  addDome(root, 2.5, new THREE.Vector3(5.7, 0, -2.5), 0.64, materials)

  for (const [x, z, height] of [
    [-3.15, -0.1, 2.15],
    [3.85, -0.1, 1.85],
    [0.1, -5.2, 1.65],
  ] as const) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, height, 5), pole)
    post.position.set(x, height / 2, z)
    post.castShadow = true
    root.add(post)
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), lantern)
    lamp.position.set(x, height + 0.03, z)
    root.add(lamp)
  }

  const shrubGeometry = new THREE.DodecahedronGeometry(0.42, 0)
  const frostShrubs = new THREE.InstancedMesh(shrubGeometry, shrub, 6)
  const transform = new THREE.Object3D()
  const shrubPositions: readonly (readonly [number, number, number])[] = [
    [-7.5, -5.9, 0.8],
    [-7.9, -4.4, 0.55],
    [7.8, -4.8, 0.7],
    [8.4, -3.7, 0.5],
    [-2.1, 5.0, 0.55],
    [3.0, 4.3, 0.65],
  ]
  shrubPositions.forEach(([x, z, scale], index) => {
    transform.position.set(x, 0.28 * scale, z)
    transform.scale.set(scale, scale * 0.65, scale)
    transform.rotation.y = index * 0.71
    transform.updateMatrix()
    frostShrubs.setMatrixAt(index, transform.matrix)
  })
  frostShrubs.instanceMatrix.needsUpdate = true
  root.add(frostShrubs)
  return root
}

function setIceFacetColors(geometry: THREE.BufferGeometry): void {
  const positions = geometry.getAttribute('position')
  const colors = new Float32Array(positions.count * 3)
  const color = new THREE.Color()
  const palette = [0x70bdda, 0x8ccce0, 0xadddea, 0x5ba9ca, paleIce]
  for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index)
    const y = positions.getY(index)
    const z = positions.getZ(index)
    const choice = Math.abs(Math.floor(x * 0.81 + y * 0.37 + z * 1.13)) % palette.length
    color.setHex(palette[choice]!)
    color.multiplyScalar(0.9 + Math.min(0.14, Math.max(0, y) * 0.009))
    colors[index * 3] = color.r
    colors[index * 3 + 1] = color.g
    colors[index * 3 + 2] = color.b
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
}

/**
 * A weathered iceberg arch.  The low, wide base is intentionally much broader
 * than its opening: the void should feel melted through a continuous ice slab,
 * not cut from a decorative freestanding arch.
 */
export function createIceArch(): THREE.Group {
  const root = new THREE.Group()
  root.name = '风蚀融冰拱'
  const outline = new THREE.Shape()
  outline.moveTo(-14, 0)
  outline.bezierCurveTo(-13.8, 4.3, -12.7, 7.8, -10.9, 10.65)
  outline.bezierCurveTo(-8.8, 14.2, -5.55, 15.9, -1.8, 16.55)
  outline.bezierCurveTo(1.0, 17.22, 4.6, 16.28, 7.35, 14.28)
  outline.bezierCurveTo(10.8, 11.8, 12.55, 7.0, 13.55, 0)
  outline.lineTo(-14, 0)
  const opening = new THREE.Path()
  opening.moveTo(-6.65, 0)
  opening.bezierCurveTo(-6.55, 3.8, -5.55, 7.2, -3.85, 8.85)
  opening.bezierCurveTo(-1.75, 10.95, 1.3, 11.5, 3.35, 9.7)
  opening.bezierCurveTo(5.55, 7.65, 6.3, 3.4, 6.55, 0)
  opening.lineTo(-6.65, 0)
  outline.holes.push(opening)

  const bodyGeometry = new THREE.ExtrudeGeometry(outline, {
    depth: 11,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.5,
    bevelThickness: 0.5,
    curveSegments: 5,
  }).toNonIndexed()
  setIceFacetColors(bodyGeometry)
  bodyGeometry.computeVertexNormals()
  const ice = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    flatShading: true,
    roughness: 0.66,
    metalness: 0.04,
  })
  const arch = new THREE.Mesh(bodyGeometry, ice)
  arch.position.z = -5.5
  arch.castShadow = arch.receiveShadow = true
  root.add(arch)
  return root
}
