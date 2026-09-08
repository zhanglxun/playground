import * as THREE from 'three'

/** Editor-only art trial. Attached to the world so its normal disposal owns all resources. */
export function createGlacierMarinePreview() {
  const root = new THREE.Group()
  root.name = '冰海生态预览 · 红船与动物浮冰'
  const surfaces = new Map<number, THREE.MeshStandardMaterial>()
  const surface = (color: number) => {
    if (!surfaces.has(color))
      surfaces.set(
        color,
        new THREE.MeshStandardMaterial({ color, roughness: 0.7, flatShading: true }),
      )
    return surfaces.get(color)!
  }
  const part = (
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
  ) => {
    const mesh = new THREE.Mesh(geometry, surface(color))
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  const box = (
    p: THREE.Object3D,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => part(p, new THREE.BoxGeometry(w, h, d), color, x, y, z)
  const oval = (
    p: THREE.Object3D,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => {
    const m = part(p, new THREE.SphereGeometry(1, 10, 7), color, x, y, z)
    m.scale.set(w, h, d)
    return m
  }
  const white = 0xf1f5ed,
    dark = 0x203d4a,
    red = 0xcd343b,
    orange = 0xf6ad49
  const motions: Array<(time: number) => void> = []
  // Each joint pivots locally; feet and tail remain planted on the ice.
  const joint = (parent: THREE.Object3D, name: string, x: number, y: number, z: number) => {
    const group = new THREE.Group()
    group.name = name
    group.position.set(x, y, z)
    parent.add(group)
    return group
  }
  const ship = new THREE.Group()
  ship.name = '极光号 · 红色破冰船'
  root.add(ship)
  ship.scale.set(0.78, 0.94, 1.32)
  // Bow faces +Z; a broad stern and tapered raised bow make the silhouette legible.
  const outline = new THREE.Shape()
  outline.moveTo(-2.7, -5.5)
  outline.lineTo(2.7, -5.5)
  outline.lineTo(2.9, 2.8)
  outline.lineTo(1.8, 5.3)
  outline.lineTo(0, 7)
  outline.lineTo(-1.8, 5.3)
  outline.lineTo(-2.9, 2.8)
  outline.closePath()
  const hull = new THREE.ExtrudeGeometry(outline, {
    depth: 2.1,
    bevelEnabled: true,
    bevelThickness: 0.25,
    bevelSize: 0.25,
    bevelSegments: 1,
  })
  hull.rotateX(Math.PI / 2)
  part(ship, hull, red, 0, 2.1, 0)
  const deck = new THREE.ShapeGeometry(outline)
  deck.rotateX(Math.PI / 2)
  deck.scale(0.92, 1, 0.92)
  deck.computeVertexNormals()
  const deckMesh = part(ship, deck, 0xd3c4a1, 0, 2.37, 0)
  deckMesh.material = surface(0xd3c4a1)
  deckMesh.material.side = THREE.DoubleSide
  box(ship, white, 0, 3.2, -1.6, 4.1, 1.7, 4.5)
  box(ship, white, 0, 4.55, -0.7, 4.6, 1.05, 2.3)
  box(ship, dark, 0, 4.6, 0.48, 3.9, 0.55, 0.06)
  for (const side of [-1, 1]) {
    box(ship, dark, side * 2.32, 4.6, -0.7, 0.06, 0.55, 1.8)
    for (let i = 0; i < 4; i++) box(ship, dark, side * 2.07, 3.3, -3.1 + i, 0.06, 0.45, 0.45)
    for (let i = 0; i < 7; i++) box(ship, white, side * 2.55, 2.8, -4.8 + i * 1.1, 0.07, 0.85, 0.07)
    box(ship, white, side * 2.55, 3.2, -1.5, 0.07, 0.07, 6.7)
    oval(ship, orange, side * 2.3, 3.45, -2.7, 0.4, 0.35, 1.2)
  }
  box(ship, red, 0, 5, -3, 1.25, 2.1, 1.4)
  box(ship, dark, 0, 6.08, -3, 1.4, 0.3, 1.55)
  box(ship, white, 0, 6.35, -0.7, 0.12, 2.7, 0.12)
  box(ship, white, 0, 7.25, -0.7, 2.1, 0.1, 0.1)
  box(ship, orange, 0.5, 7.2, -0.7, 0.85, 0.5, 0.06)
  box(ship, red, 0, 2.7, 3.9, 0.6, 0.7, 1.7)
  // Sample the same route for the boat and historical stern emission positions.
  // Slight speed variation is smooth, with heading derived from the route tangent.
  const course = (time: number) => {
    const phase = (time * Math.PI * 2) / 240
    const angle = 0.95 + phase + 0.035 * Math.sin(phase * 2)
    const dx = -91 * Math.sin(angle),
      dz = 78 * Math.cos(angle)
    const length = Math.hypot(dx, dz)
    return { x: 91 * Math.cos(angle), z: 78 * Math.sin(angle), tx: dx / length, tz: dz / length }
  }
  const wake = new THREE.Group()
  wake.name = '沿历史航迹扩散的碎浪'
  root.add(wake)
  const foamGeometry = new THREE.CircleGeometry(1, 10)
  foamGeometry.rotateX(-Math.PI / 2)
  const foamPatches = Array.from({ length: 84 }, (_, i) => {
    const material = new THREE.MeshBasicMaterial({
      color: i % 3 === 0 ? 0xe0eef0 : 0xb5d7dc,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(foamGeometry, material)
    wake.add(mesh)
    return mesh
  })
  const floes: THREE.Group[] = []
  const addFloe = (x: number, z: number, radius: number, seed: number) => {
    const group = new THREE.Group()
    group.position.set(x, 0, z)
    group.name = '动物栖息浮冰'
    const geo = new THREE.CylinderGeometry(radius, radius * 0.86, 1.3, 9)
    const positions = geo.getAttribute('position')
    for (let i = 0; i < positions.count; i++) {
      const px = positions.getX(i),
        pz = positions.getZ(i)
      const factor = 1 + 0.12 * Math.sin(Math.atan2(pz, px) * 3 + seed)
      positions.setXYZ(i, px * factor, positions.getY(i), pz * factor * 0.72)
    }
    geo.computeVertexNormals()
    part(group, geo, 0x91cbdc, 0, 0.45, 0)
    const snow = geo.clone()
    snow.scale(0.97, 0.16, 0.97)
    part(group, snow, white, 0, 1.15, 0)
    root.add(group)
    floes.push(group)
    return group
  }
  const bear = (floe: THREE.Group, x: number, z: number, scale = 1) => {
    const g = joint(floe, '北极熊 · 呼吸与张望', x, 1.28, z)
    g.scale.setScalar(scale)
    g.rotation.y = -0.55
    const phase = x * 1.7 + scale * 3
    const body = oval(g, white, 0, 1.7, 0, 1.15, 1.1, 1.9)
    const head = joint(g, '熊头颈', 0, 2.1, 1.25)
    oval(head, white, 0, 0.15, 0.55, 0.85, 0.82, 0.95)
    oval(head, white, 0, -0.08, 1.25, 0.55, 0.43, 0.65)
    oval(head, dark, 0, 0.03, 1.78, 0.24, 0.18, 0.14)
    for (const side of [-1, 1]) {
      oval(head, white, side * 0.56, 0.8, 0.4, 0.26, 0.3, 0.23)
      oval(head, dark, side * 0.48, 0.35, 1.18, 0.09, 0.09, 0.07)
      for (const t of [-1, 1]) oval(g, white, side * 0.73, 0.67, t * 1.1, 0.44, 0.72, 0.55)
    }
    motions.push((time) => {
      const breath = Math.sin(time * 1.35 + phase)
      body.scale.y = 1.1 * (1 + breath * 0.026)
      body.position.x = Math.sin(time * 0.48 + phase) * 0.055
      head.rotation.y = Math.sin(time * 0.42 + phase) * 0.24
      head.rotation.x = 0.06 + Math.sin(time * 0.7 + phase) * 0.09
      head.position.y = 2.1 + breath * 0.035
    })
  }
  const seal = (floe: THREE.Group, x: number, z: number, rotation: number) => {
    const g = joint(floe, '海豹 · 抬身休息循环', x, 1.3, z)
    g.rotation.y = rotation
    const phase = x * 0.8 + rotation * 2.7
    oval(g, 0x8c9ba6, 0, 0.43, -0.85, 0.78, 0.43, 0.9)
    const chest = joint(g, '海豹前身', 0, 0.4, -0.7)
    oval(chest, 0x8c9ba6, 0, 0.25, 0.65, 0.92, 0.64, 1.2)
    const head = joint(chest, '海豹头颈', 0, 0.55, 1.6)
    oval(head, 0xa7b4ba, 0, 0.13, 0.4, 0.65, 0.67, 0.6)
    oval(head, dark, 0, 0.12, 0.98, 0.16, 0.11, 0.1)
    const flippers: THREE.Group[] = []
    for (const side of [-1, 1]) {
      oval(head, dark, side * 0.32, 0.37, 0.9, 0.075, 0.075, 0.065)
      const flipper = joint(g, '海豹前鳍', side * 0.65, 0.25, 0.4)
      oval(flipper, 0x748897, 0, 0, 0, 0.28, 0.65, 0.16)
      flippers.push(flipper)
      oval(g, 0x748897, side * 0.35, 0.22, -1.65, 0.48, 0.15, 0.62)
    }
    const shoulder = new THREE.Vector3()
    const tip = new THREE.Vector3()
    const direction = new THREE.Vector3()
    const up = new THREE.Vector3(0, 1, 0)
    motions.push((time) => {
      // Rest, rise, hold and lower; quintic easing brings each phase to rest.
      const cycle = ((time + phase + 30) % 15) / 15
      const ease = (v: number) => {
        const t = THREE.MathUtils.clamp(v, 0, 1)
        return t * t * t * (t * (t * 6 - 15) + 10)
      }
      const lift = ease((cycle - 0.2) / 0.18) * (1 - ease((cycle - 0.63) / 0.22))
      chest.rotation.x = -0.68 * lift
      head.rotation.x = lift * 0.35 + Math.sin(time * 0.9 + phase) * 0.045
      head.rotation.y = Math.sin(time * 0.65 + phase) * (0.06 + lift * 0.2)
      flippers.forEach((flipper, i) => {
        const side = i === 0 ? -1 : 1
        // Shoulder follows the chest, while the flipper tip braces against the ice.
        shoulder
          .set(side * 0.64, 0.22, 0.95)
          .applyAxisAngle(new THREE.Vector3(1, 0, 0), chest.rotation.x)
          .add(chest.position)
        tip.set(side * 1.35, 0.17, 0.55)
        direction.subVectors(shoulder, tip)
        flipper.position.copy(shoulder).add(tip).multiplyScalar(0.5)
        flipper.quaternion.setFromUnitVectors(up, direction.clone().normalize())
        flipper.children[0]!.scale.y = direction.length() * 0.5 + 0.16
      })
    })
  }
  const penguin = (floe: THREE.Group, x: number, z: number, scale: number) => {
    const g = joint(floe, '企鹅 · 重心摆动与摆鳍', x, 1.28, z)
    g.rotation.y = -0.4 + x * 0.15
    g.scale.setScalar(scale)
    const phase = x * 2.3 + z * 1.4
    const torso = joint(g, '企鹅身体', 0, 0.25, 0)
    oval(torso, dark, 0, 0.85, 0, 0.6, 1, 0.55)
    oval(torso, white, 0, 0.8, 0.39, 0.44, 0.78, 0.23)
    const head = joint(torso, '企鹅头', 0, 1.55, 0.04)
    oval(head, dark, 0, 0.2, 0, 0.45, 0.46, 0.43)
    oval(head, orange, 0, 0.1, 0.5, 0.18, 0.12, 0.29)
    const wings: THREE.Group[] = []
    for (const side of [-1, 1]) {
      oval(head, white, side * 0.23, 0.29, 0.36, 0.12, 0.13, 0.07)
      oval(head, dark, side * 0.23, 0.29, 0.42, 0.055, 0.07, 0.035)
      const wing = joint(torso, '企鹅鳍肢', side * 0.52, 1.28, 0)
      oval(wing, dark, side * 0.13, -0.41, 0, 0.15, 0.65, 0.3)
      wings.push(wing)
      oval(g, orange, side * 0.25, 0.13, 0.2, 0.23, 0.12, 0.39)
    }
    motions.push((time) => {
      torso.rotation.z = Math.sin(time * 1.15 + phase) * 0.055
      torso.rotation.x = Math.sin(time * 0.8 + phase) * 0.028
      head.rotation.y = Math.sin(time * 0.62 + phase) * 0.25
      head.rotation.x = Math.sin(time * 1.4 + phase) * 0.045
      const flutter = (0.5 + 0.5 * Math.sin(time * 0.36 + phase)) ** 6
      wings.forEach((wing, i) => {
        const side = i === 0 ? -1 : 1
        wing.rotation.z = side * (0.2 + flutter * (0.16 + 0.1 * Math.sin(time * 3 + phase + i)))
      })
    })
  }
  bear(addFloe(49, 49, 8, 1), 0, 0)
  bear(floes[0]!, -3, -1.4, 0.55)
  const seals = addFloe(-25, 58, 7, 2)
  seal(seals, -2, 0, 0.6)
  seal(seals, 2, -1, -0.55)
  const penguins = addFloe(-67, 20, 7.5, 3)
  for (const [x, z, s] of [
    [-2, 0, 1.1],
    [0, 1.1, 1],
    [2.1, -0.4, 1.05],
    [-0.5, -1.4, 0.65],
    [3, 1.6, 0.7],
  ])
    penguin(penguins, x!, z!, s!)
  seal(addFloe(65, -25, 5, 4), 0, 0, 1.7)
  addFloe(-39, -56, 6, 5)
  addFloe(15, 62, 4, 6)
  const update = (time: number) => {
    const p = course(time)
    ship.position.set(p.x, 0.12 + Math.sin(time * 0.72) * 0.07, p.z)
    ship.rotation.set(
      Math.sin(time * 0.57) * 0.009,
      Math.atan2(p.tx, p.tz),
      Math.sin(time * 0.43 + 0.6) * 0.014,
    )
    // World-space foam stays behind when the ship turns; no rigid child ribbons.
    // Analytic history also handles editor seeks/reloads without long frame deltas.
    foamPatches.forEach((foam, i) => {
      const lifetime = 12 + (i % 5) * 0.8
      const age = (((time + i * 0.618) % lifetime) + lifetime) % lifetime
      const fraction = age / lifetime
      const emitted = course(time - age)
      const side = (i % 3) - 1
      const spread = side * (0.55 + age * 0.17) + Math.sin(i * 12.7) * (0.18 + age * 0.055)
      const stern = 7.5
      foam.position.set(
        emitted.x -
          emitted.tx * stern +
          emitted.tz * spread +
          Math.sin(age * 0.7 + i) * age * 0.018,
        0.17 + Math.sin(age + i) * 0.014,
        emitted.z -
          emitted.tz * stern -
          emitted.tx * spread +
          Math.cos(age * 0.6 + i) * age * 0.018,
      )
      foam.rotation.y = Math.atan2(emitted.tx, emitted.tz) + Math.sin(i * 2.4) * 0.5
      const size = 0.18 + age * 0.055
      foam.scale.set(size * (0.9 + (i % 3) * 0.16), 1, size * 1.7)
      foam.material.opacity = 0.55 * Math.min(1, age * 2) * (1 - fraction) ** 1.6
    })
    motions.forEach((animate) => animate(time))
    floes.forEach((floe, i) => {
      floe.position.y = Math.sin(time * 0.5 + i) * 0.1
      floe.rotation.z = Math.sin(time * 0.32 + i) * 0.012
    })
  }
  update(0)
  return { root, update }
}
