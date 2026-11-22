import * as THREE from 'three'
import { CoveModelContext, islandHeight, random } from './coveGeometry'
import type { CoveBoatPose } from './coveNavigation'
import { CORAL_COVE_LANDMARKS } from './coralCoveLandmarks'

/** Closed, shallow-water loops, deliberately clear of both island shorelines. */
export function coveTurtlePose(t: number, index: number) {
  const paths = [
    [19, 4, 2, 3],
    [0, 19, 4, 1.5],
    [-50, -25, 1.2, 3],
  ] as const
  const [cx, cz, rx, rz] = paths[index % paths.length]!
  const angle = t * 0.027 + index * 2.1
  return {
    x: cx + Math.cos(angle) * rx,
    z: cz + Math.sin(angle) * rz,
    heading: Math.atan2(-Math.sin(angle) * rx, Math.cos(angle) * rz),
  }
}

/** A fixed population and fixed instance pools: no particles or meshes allocated per frame. */
export function createCoveEcology(ctx: CoveModelContext, root: THREE.Group) {
  const group = new THREE.Group()
  group.name = 'cove-ecology'
  group.userData.species = ['reef-fish', 'seabird', 'flying-fish', 'sea-turtle']
  root.add(group)
  const wingGeometry = ctx.geometry(new THREE.BufferGeometry())
  wingGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0, 0.9, 0, -0.24, 0.55, 0, 0.24], 3),
  )
  wingGeometry.setIndex([0, 2, 1])
  wingGeometry.computeVertexNormals()
  const bodies = new THREE.InstancedMesh(ctx.round, ctx.solid, 160)
  const wings = new THREE.InstancedMesh(wingGeometry, ctx.foliage, 100)
  const ringMaterial = ctx.material(
    new THREE.MeshStandardMaterial({
      color: 0xd8f7ed,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    }),
  )
  const rings = new THREE.InstancedMesh(ctx.ring, ringMaterial, 8)
  const spray = new THREE.InstancedMesh(ctx.round, ringMaterial, 32)
  group.add(bodies, wings, rings, spray)
  for (const mesh of [bodies, wings, rings, spray]) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
  }
  bodies.castShadow = wings.castShadow = true
  rings.renderOrder = spray.renderOrder = 5
  const matrix = new THREE.Matrix4(),
    p = new THREE.Vector3(),
    q = new THREE.Quaternion(),
    s = new THREE.Vector3(),
    e = new THREE.Euler(),
    color = new THREE.Color()
  let bodyIndex = 0,
    wingIndex = 0,
    ringIndex = 0,
    sprayIndex = 0
  function put(
    mesh: THREE.InstancedMesh,
    index: number,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    yaw: number,
    tint: number,
    roll = 0,
    pitch = 0,
  ) {
    p.set(x, y, z)
    s.set(sx, sy, sz)
    q.setFromEuler(e.set(pitch, yaw, roll))
    mesh.setMatrixAt(index, matrix.compose(p, q, s))
    if (mesh === bodies || mesh === wings) mesh.setColorAt(index, color.setHex(tint))
  }
  function body(
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    yaw: number,
    tint: number,
  ) {
    put(bodies, bodyIndex++, x, y, z, sx, sy, sz, yaw, tint)
  }
  function wing(
    x: number,
    y: number,
    z: number,
    size: number,
    yaw: number,
    tint: number,
    flap: number,
    side: number,
  ) {
    put(wings, wingIndex++, x, y, z, size * side, size, size, yaw, tint, flap * side)
  }
  function splash(x: number, z: number, age: number) {
    if (age < 0 || age > 1.25 || ringIndex >= 8) return
    const radius = 0.12 + age * 0.7
    put(
      rings,
      ringIndex++,
      x,
      0.085,
      z,
      radius,
      radius,
      0.08 * (1 - age / 1.3),
      0,
      0xffffff,
      0,
      Math.PI / 2,
    )
    for (let j = 0; j < 4; j++) {
      const a = (j * Math.PI) / 2,
        height = Math.max(0, Math.sin((age / 1.25) * Math.PI)) * 0.45
      const size = Math.max(0.002, (1 - age / 1.25) * 0.055)
      put(
        spray,
        sprayIndex++,
        x + Math.cos(a) * age * 0.5,
        0.1 + height,
        z + Math.sin(a) * age * 0.5,
        size,
        size * 1.6,
        size,
        0,
        0xffffff,
      )
    }
  }
  const fishHomes = Array.from({ length: 48 }, (_, i) => {
    const a = i * 2.39996
    const radius = 0.5 + random(i + 8) * (i >= 30 ? 6 : 1.7)
    return {
      x: Math.cos(a) * radius,
      z: Math.sin(a) * radius * 1.4,
      reef: i >= 30 ? 3 : i % 4,
      seed: random(i + 80),
    }
  })
  const reefIds = ['cove-reef-west', 'cove-reef-east', 'cove-reef-south', 'cove-reef-secondary']
  const reefDefaults = reefIds.map((id) => {
    const placement = CORAL_COVE_LANDMARKS.find((item) => item.id === id)!
    return [
      placement.position[0],
      placement.position[2],
      'rotationY' in placement ? placement.rotationY : 0,
    ] as const
  })
  const reefNodes = new Map<string, THREE.Object3D>()
  const worldPoint = new THREE.Vector3()
  function reefPoint(index: number, x: number, z: number) {
    const node = reefNodes.get(reefIds[index]!)
    if (node) {
      worldPoint.set(x, 0, z)
      node.localToWorld(worldPoint)
      root.worldToLocal(worldPoint)
    } else {
      const [cx, cz, yaw] = reefDefaults[index]!
      worldPoint.set(
        cx + Math.cos(yaw) * x + Math.sin(yaw) * z,
        0,
        cz - Math.sin(yaw) * x + Math.cos(yaw) * z,
      )
    }
    return { x: worldPoint.x, z: worldPoint.z }
  }
  function wetHome(home: (typeof fishHomes)[number]) {
    const initial = reefPoint(home.reef, home.x, home.z)
    if (islandHeight(initial.x, initial.z) < -0.8) return initial
    // Fixed local search: a shore-adjacent patch retains fish in its wet portion.
    for (let i = 0; i < 24; i++) {
      const angle = i * 2.39996 + home.seed * 4
      const candidate = reefPoint(home.reef, Math.cos(angle) * 2.4, Math.sin(angle) * 3.7)
      if (islandHeight(candidate.x, candidate.z) < -0.8) return candidate
    }
    return undefined // A reef deliberately moved entirely onto land has no habitat.
  }
  function clipSwim(home: { x: number; z: number }, x: number, z: number) {
    let fraction = 1
    for (let i = 1; i <= 12; i++) {
      if (islandHeight(home.x + ((x - home.x) * i) / 12, home.z + ((z - home.z) * i) / 12) > -0.7) {
        fraction = (i - 1) / 12
        break
      }
    }
    return { x: home.x + (x - home.x) * fraction, z: home.z + (z - home.z) * fraction }
  }
  const birds = [
    { x: 14, z: 4 },
    { x: -13, z: 3 },
    { x: -30, z: -12 },
  ]
  const flightStarts = birds.map(() => -Infinity)
  const fishOffsets = fishHomes.map(() => ({ x: 0, z: 0 }))
  let previousTime = -1
  function update(elapsed: number, boat: Pick<CoveBoatPose, 'x' | 'z'>, interactive = false) {
    const t = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0
    const delta = Math.max(0, Math.min(0.1, t - previousTime))
    if (t < previousTime || t - previousTime > 1) {
      flightStarts.fill(-Infinity)
      fishOffsets.forEach((offset) => {
        offset.x = offset.z = 0
      })
    }
    previousTime = t
    for (const mesh of [bodies, wings, rings, spray]) mesh.instanceMatrix.array.fill(0)
    bodyIndex = wingIndex = ringIndex = sprayIndex = 0
    // Landmarks are created after this module; discover lazily and retain live transforms.
    root.traverse((node) => {
      const id = node.userData.sceneElementId as string | undefined
      if (id && reefIds.includes(id)) reefNodes.set(id, node)
    })
    for (const [i, home] of fishHomes.entries()) {
      const habitat = wetHome(home)
      if (!habitat) continue
      const angle = t * 0.35 + home.seed * 20
      const baseX = habitat.x + Math.sin(angle) * 0.65,
        baseZ = habitat.z + Math.cos(angle * 0.8) * 0.6
      const dx = baseX - boat.x,
        dz = baseZ - boat.z,
        distance = Math.hypot(dx, dz)
      const fear = Math.max(0, 1 - distance / 4)
      let desiredX = (dx / Math.max(distance, 0.01)) * fear * 1.6
      let desiredZ = (dz / Math.max(distance, 0.01)) * fear * 1.6
      // 登录页「点水面」：鱼群朝点击处聚拢一小会儿，再散开（`coveAttractor` 由调用方写在世界根上）。
      const pull = root.userData.coveAttractor as
        { x: number; z: number; start: number; duration: number } | undefined
      let pulling = false
      let pullYaw: number | null = null
      if (pull) {
        const age = t - pull.start
        if (age >= 0 && age < pull.duration) {
          // 缓缓靠拢（约 2 秒才拉满）、再缓缓散开，鱼是游过去的，不是瞬移。
          const weight = Math.min(1, age / 2) * Math.min(1, (pull.duration - age) / 2.6)
          const tx = pull.x - baseX,
            tz = pull.z - baseZ,
            reach = Math.hypot(tx, tz)
          if (reach < 14 && reach > 0.01) {
            const amount = Math.min(reach, 3.4) * weight * weight
            desiredX += (tx / reach) * amount
            desiredZ += (tz / reach) * amount
            pulling = true
            if (reach > 0.8 && weight > 0.25) pullYaw = Math.atan2(tx, tz)
          }
        }
      }
      const offset = fishOffsets[i]!
      const smooth = interactive || pulling || Math.hypot(offset.x, offset.z) > 0.02
      const blend = smooth
        ? 1 - Math.exp(-delta * (fear > 0 ? 4 : pulling ? 0.7 : 1.2))
        : 1
      offset.x += (desiredX - offset.x) * blend
      offset.z += (desiredZ - offset.z) * blend
      const { x, z } = clipSwim(habitat, baseX + offset.x, baseZ + offset.z)
      const ground = islandHeight(x, z)
      const y = Math.min(-0.34, ground + 0.5 + home.seed * 0.3)
      const yaw =
        fear > 0.05 ? Math.atan2(dx, dz) : pullYaw !== null ? pullYaw : Math.atan2(Math.cos(angle), -0.8 * Math.sin(angle * 0.8))
      const tint = [0xeac85c, 0x60bcba, 0xe69b77][i % 3]!
      body(x, y, z, 0.055, 0.1, 0.2, yaw, tint)
      wing(
        x - Math.sin(yaw) * 0.17,
        y,
        z - Math.cos(yaw) * 0.17,
        0.18,
        yaw + Math.PI / 2 + Math.sin(t * (9 + fear * 9) + i) * 0.5,
        tint,
        Math.PI / 2,
        1,
      )
    }
    // Seabirds rest on the water and startle into low, flapping flight near the boat.
    for (const [i, home] of birds.entries()) {
      const startled = Math.hypot(home.x - boat.x, home.z - boat.z) < 6
      if (interactive && startled && t - flightStarts[i]! > 11) flightStarts[i] = t
      const phase = interactive ? t - flightStarts[i]! : (t + i * 3.7) % 11
      const eventActive = interactive ? phase < 7.25 : startled
      const flight = eventActive && phase < 6
      const lift = flight ? Math.sin((phase / 6) * Math.PI) : 0
      const x = home.x + lift * 2.8,
        z = home.z - lift * 1.8,
        y = 0.2 + lift * 2.4
      body(x, y, z, 0.13, 0.13, 0.28, 2.1, 0xf5f3df)
      body(x + 0.19, y + 0.09, z - 0.12, 0.095, 0.095, 0.12, 2.1, 0xffffff)
      body(x + 0.29, y + 0.07, z - 0.18, 0.035, 0.04, 0.095, 2.1, 0xd2a458)
      for (const side of [-1, 1])
        wing(
          x,
          y + 0.04,
          z,
          flight ? 0.67 : 0.3,
          2.1,
          0xe6ebe3,
          flight ? Math.sin(t * 10 + i) * 0.6 : -0.6,
          side,
        )
      if (eventActive) splash(home.x, home.z, phase < 1.25 ? phase : phase - 6)
    }
    // Flying fish have slender blue bodies, lateral fins and a ballistic surface arc.
    for (let i = 0; i < 3; i++) {
      const phase = (t + i * 4.3) % 13
      if (phase > 3.4) continue
      const x = 12 + i * 3 + phase * 1.1,
        z = -7 + i * 4
      const y = 0.12 + Math.sin(Math.min(1, phase / 2.2) * Math.PI) * 0.65
      if (phase <= 2.2) {
        body(x, y, z, 0.065, 0.065, 0.27, Math.PI / 2, 0x7bbfc4)
        for (const side of [-1, 1]) wing(x, y, z, 0.4, Math.PI / 2, 0xb9dddd, 0.08, side)
      }
      splash(12 + i * 3, z, phase)
      splash(14.42 + i * 3, z, phase - 2.2)
    }
    for (let i = 0; i < 3; i++) {
      const { x, z, heading: yaw } = coveTurtlePose(t, i)
      const y = -0.43 - i * 0.13,
        shellY = y + 0.18
      body(x, y, z, 0.36, 0.17, 0.46, yaw, 0x4b9272)
      // Small separated scutes reveal a shell pattern without new material/draw batches.
      for (let scute = 0; scute < 7; scute++) {
        const a = (scute * Math.PI) / 3
        const lateral = scute === 6 ? 0 : Math.cos(a) * 0.19
        const longitudinal = scute === 6 ? 0 : Math.sin(a) * 0.27
        body(
          x + Math.cos(yaw) * lateral + Math.sin(yaw) * longitudinal,
          shellY - (scute === 6 ? 0 : 0.035),
          z - Math.sin(yaw) * lateral + Math.cos(yaw) * longitudinal,
          scute === 6 ? 0.11 : 0.085,
          0.035,
          0.12,
          yaw,
          scute % 2 ? 0x87ad70 : 0x6eaa73,
        )
      }
      body(x + Math.sin(yaw) * 0.48, y, z + Math.cos(yaw) * 0.48, 0.13, 0.1, 0.17, yaw, 0x83bd83)
      for (const side of [-1, 1])
        for (const front of [-1, 1]) {
          const lateral = side * 0.36,
            longitudinal = front * 0.23
          body(
            x + Math.cos(yaw) * lateral + Math.sin(yaw) * longitudinal,
            y - 0.03 + Math.sin(t * 1.7 + front) * 0.025,
            z - Math.sin(yaw) * lateral + Math.cos(yaw) * longitudinal,
            0.25,
            0.035,
            0.1,
            yaw + side * front * 0.35,
            0x83b889,
          )
        }
    }
    for (const [mesh, count] of [
      [bodies, bodyIndex],
      [wings, wingIndex],
      [rings, ringIndex],
      [spray, sprayIndex],
    ] as const) {
      mesh.count = count
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }
  update(0, { x: 9.5, z: 14 })
  let disposed = false
  return {
    update,
    dispose() {
      if (disposed) return
      disposed = true
      for (const mesh of [bodies, wings, rings, spray]) mesh.dispose()
      group.removeFromParent()
    },
  }
}
