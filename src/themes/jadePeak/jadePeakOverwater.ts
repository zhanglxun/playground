import * as THREE from 'three'
import { LowPolyModelContext, type Vec3 } from '../shared/lowPolyModelContext'
import { placeLandmark } from '../shared/landmarkPlacement'
import type { WorldDefinition } from '../types'
import { JADE_RADII, jadePeakHeight, shapedRadius, shoreDrift } from './jadePeakTerrain'

const DECK = 0xb99769,
  DARK = 0x70543b,
  RAIL = 0xd9c6a1,
  WALL = 0xe9dfc5
const FLOOR = 1.15

/** 局部 +z 指向私人露台；坐标变换与 Three.js 的 Y 轴旋转一致。 */
export function jadeHousePoint(
  center: THREE.Vector2,
  yaw: number,
  u: number,
  v: number,
): THREE.Vector2 {
  return new THREE.Vector2(
    center.x + u * Math.cos(yaw) + v * Math.sin(yaw),
    center.y - u * Math.sin(yaw) + v * Math.cos(yaw),
  )
}

export function jadeOverwaterLayout() {
  const angle = -0.55
  const outward = new THREE.Vector2(Math.cos(angle), Math.sin(angle))
  const sideways = new THREE.Vector2(-outward.y, outward.x)
  const factor = 100 / shapedRadius(outward.x * 100, outward.y * 100)
  const start = outward.clone().multiplyScalar((JADE_RADII.shore + shoreDrift(angle) - 4) * factor)
  // 短引桥接三折主桥；转折是实际节点，不是弧线的折线近似。
  const route = [
    [0, 0],
    [9, 1],
    [17, 24],
    [29, -10],
    [43, 13],
  ].map(([u, v]) => start.clone().addScaledVector(outward, u!).addScaledVector(sideways, v!))
  const houses: { center: THREE.Vector2; join: THREE.Vector2; yaw: number; segment: number }[] = []
  for (let segment = 1; segment < route.length - 1; segment++) {
    const a = route[segment]!,
      b = route[segment + 1]!
    const direction = b.clone().sub(a).normalize()
    const normal = new THREE.Vector2(-direction.y, direction.x)
    for (const [t, side] of [
      [0.32, -1],
      [0.72, 1],
      [0.72, -1],
      [0.32, 1],
    ]) {
      const join = a.clone().lerp(b, t!)
      const center = join.clone().addScaledVector(normal, side! * 8)
      const h = jadePeakHeight(center.x, center.y)
      if (h > -0.65 || h < -4.5 || houses.some((p) => p.center.distanceTo(center) < 10)) continue
      // 别的主桥段不能穿入房屋或私人露台。
      const tooClose = route.slice(0, -1).some((p, i) => {
        if (i === segment) return false
        const d = route[i + 1]!.clone().sub(p)
        const k = THREE.MathUtils.clamp(center.clone().sub(p).dot(d) / d.lengthSq(), 0, 1)
        return center.distanceTo(p.clone().addScaledVector(d, k)) < 6.8
      })
      if (!tooClose)
        houses.push({ center, join, yaw: Math.atan2(normal.x * side!, normal.y * side!), segment })
    }
  }
  return { route, houses }
}

function roofGeometry(ctx: LowPolyModelContext) {
  // 四坡长脊屋顶：比圆锥更能读出屋身、檐口和朝向。
  const points = [
    [-1, 0, -1],
    [1, 0, -1],
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, -0.48],
    [0, 1, 0.48],
  ]
  const faces = [0, 4, 1, 1, 4, 5, 1, 5, 2, 2, 5, 3, 3, 5, 4, 3, 4, 0, 0, 1, 2, 0, 2, 3]
  const g = new THREE.BufferGeometry()
  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      faces.flatMap((i) => points[i]!),
      3,
    ),
  )
  g.computeVertexNormals()
  return ctx.geometry(g)
}

export function buildJadeOverwater(
  ctx: LowPolyModelContext,
  root: THREE.Group,
  definition: Readonly<WorldDefinition>,
): () => void {
  const movers: (() => void)[] = []
  const { route, houses } = jadeOverwaterLayout()
  const post = ctx.geometry(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true))
  const roof = roofGeometry(ctx)
  // 水位接触弧跟随可编辑水屋，桩脚落在海床、波纹落在海面，两层高度一眼可区分。
  const contactArc = ctx.geometry(new THREE.RingGeometry(0.53, 0.73, 20, 1, 0, Math.PI * 1.25))
  contactArc.rotateX(-Math.PI / 2)
  const contactMaterial = ctx.material(
    new THREE.MeshBasicMaterial({
      color: 0xe9fff5,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  )
  const contact = new THREE.InstancedMesh(contactArc, contactMaterial, houses.length * 6)
  contact.name = '水屋桩脚 · 海面接触波纹'
  contact.renderOrder = 5
  contact.castShadow = false
  contact.receiveShadow = false
  root.add(contact)
  const pillar = (p: THREE.Vector2, top = FLOOR + 0.8) =>
    ctx.beam(root, [p.x, jadePeakHeight(p.x, p.y) - 0.3, p.y], [p.x, top, p.y], 0.105, DARK, post)
  const plankWalk = (
    a: THREE.Vector2,
    b: THREE.Vector2,
    width: number,
    joins: THREE.Vector2[] = [],
    ramp = false,
  ) => {
    const d = b.clone().sub(a),
      length = d.length(),
      yaw = Math.atan2(d.x, d.y)
    const yAt = (t: number) =>
      ramp ? THREE.MathUtils.lerp(Math.max(0.22, jadePeakHeight(a.x, a.y) + 0.16), FLOOR, t) : FLOOR
    const n = Math.ceil(length / 0.45)
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n,
        p = a.clone().lerp(b, t)
      ctx.add(
        root,
        ctx.box,
        i % 5 === 0 ? 0xad875c : DECK,
        [p.x, yAt(t), p.y],
        [width, 0.16, length / n - 0.025],
        [0, yaw, 0],
      )
    }
    const count = Math.ceil(length / 2.7)
    for (const side of [-1, 1]) {
      for (let i = 0; i <= count; i++) {
        const t = i / count,
          p = jadeHousePoint(a.clone().lerp(b, t), yaw, side * (width / 2 - 0.12), 0)
        if (joins.some((j) => j.distanceTo(p) < 1.7)) continue
        pillar(p, yAt(t) + 0.75)
        if (i < count) {
          const q = jadeHousePoint(
            a.clone().lerp(b, (i + 1) / count),
            yaw,
            side * (width / 2 - 0.12),
            0,
          )
          if (
            joins.some((j) => j.distanceTo(q) < 1.7 || j.distanceTo(p.clone().lerp(q, 0.5)) < 1.7)
          )
            continue
          ctx.beam(
            root,
            [p.x, yAt(t) + 0.68, p.y],
            [q.x, yAt((i + 1) / count) + 0.68, q.y],
            0.045,
            RAIL,
            post,
          )
        }
      }
    }
  }
  route.slice(0, -1).forEach((p, i) =>
    plankWalk(
      p,
      route[i + 1]!,
      2.25,
      houses.filter((h) => h.segment === i).map((h) => h.join),
      i === 0,
    ),
  )
  for (const p of route.slice(1)) {
    ctx.add(root, ctx.box, DECK, [p.x, FLOOR - 0.02, p.y], [3, 0.19, 3], [0, -0.55, 0])
  }

  houses.forEach(({ center, join, yaw }, index) => {
    const houseRoot = new THREE.Group()
    houseRoot.name = `水屋 ${index + 1} · 私人露台`
    placeLandmark(houseRoot, definition, `jade-waterhouse-${index + 1}`)
    root.add(houseRoot)
    const at = (u: number, y: number, v: number): [number, number, number] => {
      const p = jadeHousePoint(center, yaw, u, v)
      return [p.x - center.x, y, p.y - center.y]
    }
    const box = (color: number, u: number, y: number, v: number, scale: Vec3, tilt = 0) =>
      ctx.add(houseRoot, ctx.box, color, at(u, y, v), scale, [tilt, yaw, 0])
    const beam = (a: Vec3, b: Vec3, radius = 0.065, color = RAIL) =>
      ctx.beam(houseRoot, at(...a), at(...b), radius, color, post)
    // 屋底、露台和桩基，逐根柱子采海床，不用屋心深度代替。
    box(DARK, 0, FLOOR - 0.1, 0.8, [5.6, 0.25, 7.3])
    for (let v = -2.6; v < 4.4; v += 0.38)
      box(Math.round(v * 10) % 3 ? DECK : 0xc5a778, 0, FLOOR + 0.04, v, [5.55, 0.08, 0.35])
    const pileSites = [-2.4, 2.4].flatMap((u) => [-2.3, 1, 4].map((v) => [u, v] as const))
    const piles = new THREE.InstancedMesh(post, ctx.solid, pileSites.length)
    piles.name = `水屋 ${index + 1} · 贴海床支柱`
    pileSites.forEach((_, i) => piles.setColorAt(i, new THREE.Color(DARK)))
    piles.castShadow = true
    piles.receiveShadow = true
    houseRoot.add(piles)
    box(WALL, 0, FLOOR + 1.3, -0.3, [4.35, 2.5, 3.95])
    // 深色门洞、门槛、木框与半开的百叶窗。
    for (const v of [-2.29, 1.69]) {
      box(0x315b59, 0, FLOOR + 1.13, v, [1.55, 2.15, 0.08])
      for (const u of [-0.83, 0.83])
        box(RAIL, u, FLOOR + 1.2, v + Math.sign(v) * 0.05, [0.12, 2.36, 0.12])
      box(RAIL, 0, FLOOR + 2.35, v, [1.85, 0.12, 0.16])
      box(DARK, 0, FLOOR + 1.1, v + Math.sign(v) * 0.07, [0.07, 2.1, 0.1])
    }
    for (const side of [-1, 1]) {
      box(0x3b7677, side * 2.19, FLOOR + 1.43, -0.4, [0.06, 1.03, 1.65])
      for (const v of [-1.4, 0.6]) {
        box(index % 2 ? 0x75918a : 0x8b9d86, side * 2.28, FLOOR + 1.43, v, [0.15, 1.2, 0.46])
        for (let j = 0; j < 5; j++)
          box(DARK, side * 2.37, FLOOR + 1.01 + j * 0.2, v, [0.04, 0.035, 0.4])
      }
    }
    // 主屋厚茅檐 + 四层错开的草束。四屋的冷暖略有差别，
    // 大尺度下先读到组团，再拉近看檐口与草束。
    const roofTones =
      index % 2 === 0
        ? [0x90734d, 0xb79b68, 0xa28658, 0xc0a873]
        : [0x887452, 0xa9956e, 0x97845c, 0xb5a179]
    for (let layer = 0; layer < 4; layer++) {
      const scale = 1 - layer * 0.18
      ctx.add(
        houseRoot,
        roof,
        roofTones[layer]!,
        at(0, FLOOR + 2.58 + layer * 0.36, -0.3),
        [2.72 * scale, 1.82 * scale, 2.8 * scale],
        [0, yaw, 0],
      )
    }
    // Two broad woven bands sit on the exposed lower slope; they survive the
    // overview scale where individual straw blades would simply alias away.
    for (const u of [-1.95, 1.95])
      box(index % 2 ? 0x726449 : 0x775d40, u, FLOOR + 3.16, -0.3, [0.2, 0.08, 4.65])
    // Sloped straw bundles break up the broad single-colour faces. Their scale
    // is chosen for a near play view, not sub-pixel strands seen only in a render.
    for (const side of [-1, 1])
      for (let i = 0; i < 5; i++) {
        const v = -2.05 + i * 0.88
        beam(
          [side * 1.42, FLOOR + 3.52, v],
          [side * 2.68, FLOOR + 2.62, v + (i % 2 ? 0.08 : -0.05)],
          0.042,
          i % 3 === 0 ? 0xd5bb85 : 0x796344,
        )
      }
    box(DARK, 0, FLOOR + 4.43, -0.3, [0.28, 0.17, 3.15])
    // 露台小棚，与主屋留出可见的门和活动空间。
    for (const u of [-2.35, 2.35]) beam([u, FLOOR, 3.3], [u, FLOOR + 2.15, 3.3], 0.09, DARK)
    for (let u = -2.4; u <= 2.4; u += 0.6)
      beam([u, FLOOR + 2.35, 1.6], [u, FLOOR + 2.15, 3.5], 0.07, DARK)
    box(0xe0d7b5, -0.75, FLOOR + 2.23, 2.55, [3.1, 0.07, 1.9], -0.09)
    // 露台只围侧边，朝海面留下下水口。
    for (const side of [-1, 1]) {
      for (const v of [1.9, 3.05, 4.25])
        beam([side * 2.65, FLOOR, v], [side * 2.65, FLOOR + 0.78, v])
      beam([side * 2.65, FLOOR + 0.73, 1.9], [side * 2.65, FLOOR + 0.73, 4.25], 0.045)
      beam([side * 2.65, FLOOR + 0.73, 4.25], [side * 0.85, FLOOR + 0.73, 4.25], 0.045)
    }
    // 两张躺椅、织物、矮茶几与杯子：生活痕迹保持有用的尺度。
    for (const u of [-1.55, 1.5]) {
      box(DARK, u, FLOOR + 0.25, 3.18, [0.9, 0.12, 1.45])
      box(index % 2 ? 0xd0b88b : 0x80aaa0, u, FLOOR + 0.36, 3.25, [0.8, 0.12, 1.22])
      box(RAIL, u, FLOOR + 0.64, 2.65, [0.85, 0.75, 0.12], -0.35)
      for (const v of [2.7, 3.7]) box(DARK, u, FLOOR + 0.12, v, [0.72, 0.25, 0.12])
    }
    box(DECK, 0, FLOOR + 0.36, 3.05, [0.75, 0.12, 0.65])
    box(DARK, 0, FLOOR + 0.17, 3.05, [0.15, 0.34, 0.15])
    ctx.add(houseRoot, ctx.cylinder, 0xf1e8cf, at(0.16, FLOOR + 0.5, 3.05), [0.09, 0.15, 0.09])
    box(0xd78362, -1.55, FLOOR + 0.44, 3.5, [0.78, 0.035, 0.43])
    // 花盆接在入户门边，不堵通道。
    for (const u of [-1.7, 1.7]) {
      ctx.add(houseRoot, ctx.cylinder, 0xad7758, at(u, FLOOR + 0.26, -2.2), [0.27, 0.48, 0.27])
      for (let j = 0; j < 5; j++)
        ctx.add(
          houseRoot,
          ctx.gardenLeaf,
          0x57834f,
          at(u, FLOOR + 0.5, -2.2),
          [0.7, 0.8, 0.75],
          [0, yaw + j * 1.26, 0.4],
          ctx.foliage,
        )
    }
    // 真正延伸到水里的双扶手梯与踏步。
    for (const u of [-0.48, 0.48]) beam([u, FLOOR + 0.45, 4.28], [u, -0.7, 4.85], 0.055, DARK)
    for (let j = 0; j < 6; j++) box(RAIL, 0, FLOOR - j * 0.32, 4.35 + j * 0.1, [1.04, 0.08, 0.27])
    // 檐下灯、救生圈与系在桩边的独木舟。
    box(DARK, 1.25, FLOOR + 1.95, 1.82, [0.22, 0.4, 0.24])
    ctx.add(
      houseRoot,
      ctx.box,
      0xffe0a3,
      at(1.25, FLOOR + 1.96, 1.97),
      [0.13, 0.23, 0.08],
      [0, yaw, 0],
      ctx.glow,
    )
    ctx.add(
      houseRoot,
      ctx.ring,
      0xe8a06d,
      at(2.72, FLOOR + 0.55, 3.5),
      [0.33, 0.33, 0.33],
      [0, yaw + Math.PI / 2, 0],
    )
    if (index % 2 === 0) {
      ctx.add(
        houseRoot,
        ctx.round,
        index % 3 ? 0xcb9266 : 0x6d9b93,
        at(3.6, 0.08, 2.7),
        [0.47, 0.23, 1.75],
        [0, yaw + 0.13, 0],
      )
      box(DARK, 3.6, 0.27, 2.7, [0.52, 0.05, 1.55])
      beam([2.7, FLOOR, 4], [3.6, 0.22, 4], 0.025, RAIL)
      beam([3.2, 0.33, 1.5], [4, 0.33, 3.8], 0.035, DARK)
    }

    // 支桥由固定主桥接点与可移动屋门实时求解；木桩每帧重新采海床。
    const plankCount = 22
    const branch = new THREE.InstancedMesh(ctx.box, ctx.solid, plankCount + 2)
    branch.name = `水屋 ${index + 1} · 自动连接入户桥`
    for (let i = 0; i < plankCount + 2; i++)
      branch.setColorAt(i, new THREE.Color(i < plankCount ? (i % 5 ? DECK : 0xad875c) : RAIL))
    branch.castShadow = true
    branch.receiveShadow = true
    root.add(branch)
    const branchPiles = new THREE.InstancedMesh(post, ctx.solid, 2)
    for (let i = 0; i < 2; i++) branchPiles.setColorAt(i, new THREE.Color(DARK))
    branchPiles.castShadow = true
    branchPiles.receiveShadow = true
    root.add(branchPiles)
    const origin = new THREE.Vector2()
    const entrance = jadeHousePoint(origin, yaw, 0, -2.65)
    const unitY = new THREE.Vector3(0, 1, 0)
    const pose = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      pos = new THREE.Vector3(),
      scale = new THREE.Vector3()
    const lastHouseMatrix = new THREE.Matrix4()
    let hasHouseMatrix = false
    movers.push(() => {
      houseRoot.updateWorldMatrix(true, false)
      // The route and seabed are static. Rebuild these instance buffers only when
      // the editable house actually moves; the world update also runs while orbiting.
      if (hasHouseMatrix && lastHouseMatrix.equals(houseRoot.matrixWorld)) return
      lastHouseMatrix.copy(houseRoot.matrixWorld)
      hasHouseMatrix = true
      for (const [i, [u, v]] of pileSites.entries()) {
        const local = jadeHousePoint(origin, yaw, u, v)
        const surface = houseRoot.localToWorld(new THREE.Vector3(local.x, 0, local.y))
        pose.compose(
          pos.set(surface.x, 0.04, surface.z),
          q.setFromAxisAngle(unitY, yaw + i * 1.7),
          scale.setScalar(0.84 + ((index * 7 + i * 3) % 5) * 0.1),
        )
        contact.setMatrixAt(index * pileSites.length + i, pose)
        const seabed = jadePeakHeight(surface.x, surface.z) - 0.3
        const bottom = houseRoot.worldToLocal(new THREE.Vector3(surface.x, seabed, surface.z))
        const height = Math.max(0.1, FLOOR - bottom.y)
        pose.compose(
          pos.set(local.x, bottom.y + height / 2, local.y),
          q.identity(),
          scale.set(0.105, height, 0.105),
        )
        piles.setMatrixAt(i, pose)
      }
      piles.instanceMatrix.needsUpdate = true
      piles.computeBoundingSphere()
      contact.instanceMatrix.needsUpdate = true
      contact.computeBoundingSphere()
      const door = houseRoot.localToWorld(new THREE.Vector3(entrance.x, FLOOR, entrance.y))
      const start = new THREE.Vector3(join.x, FLOOR, join.y)
      const delta = door.clone().sub(start),
        length = Math.max(0.1, Math.hypot(delta.x, delta.z))
      q.setFromAxisAngle(unitY, Math.atan2(delta.x, delta.z))
      const lateral = new THREE.Vector3(
        Math.cos(Math.atan2(delta.x, delta.z)),
        0,
        -Math.sin(Math.atan2(delta.x, delta.z)),
      )
      for (let i = 0; i < plankCount; i++) {
        const t = (i + 0.5) / plankCount
        pos.copy(start).lerp(door, t)
        pose.compose(pos, q, scale.set(1.45, 0.15, length / plankCount - 0.018))
        branch.setMatrixAt(i, pose)
      }
      for (let side = 0; side < 2; side++) {
        pos
          .copy(start)
          .lerp(door, 0.5)
          .addScaledVector(lateral, (side ? 1 : -1) * 0.67)
        pos.y += 0.53
        pose.compose(pos, q, scale.set(0.06, 0.06, length))
        branch.setMatrixAt(plankCount + side, pose)
        const t = side ? 0.7 : 0.3
        pos
          .copy(start)
          .lerp(door, t)
          .addScaledVector(lateral, (side ? 1 : -1) * 0.67)
        const seabed = jadePeakHeight(pos.x, pos.z) - 0.3
        const height = Math.max(0.1, FLOOR + 0.53 - seabed)
        pos.y = seabed + height / 2
        pose.compose(pos, new THREE.Quaternion(), scale.set(0.105, height, 0.105))
        branchPiles.setMatrixAt(side, pose)
      }
      branch.instanceMatrix.needsUpdate = true
      branchPiles.instanceMatrix.needsUpdate = true
      branch.computeBoundingSphere()
      branchPiles.computeBoundingSphere()
    })
  })
  // 终点公共歇脚台：座凳和疏透凉棚，给折线一个有意义的终点。
  const end = route.at(-1)!
  ctx.add(root, ctx.box, DECK, [end.x, FLOOR, end.y], [4.3, 0.2, 4.3])
  for (const u of [-1.8, 1.8])
    for (const v of [-1.8, 1.8]) pillar(end.clone().add(new THREE.Vector2(u, v)), FLOOR + 2.8)
  for (let u = -2; u <= 2; u += 0.5)
    ctx.add(root, ctx.box, RAIL, [end.x + u, FLOOR + 2.8, end.y], [0.13, 0.17, 4.5])
  for (const u of [-1.55, 1.55])
    ctx.add(root, ctx.box, DARK, [end.x + u, FLOOR + 0.4, end.y], [0.55, 0.18, 2.7])
  return () => movers.forEach((update) => update())
}
