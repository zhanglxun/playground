import * as THREE from 'three'
import { CoveModelContext, random, COVE_ISLANDS, shorePoint, type Vec3 } from './coveGeometry'
import { CORAL_COVE_LANDMARKS } from './coralCoveLandmarks'

const WOOD = 0xab743c,
  LIGHT_WOOD = 0xd4a866,
  DARK_WOOD = 0x785039
const GREENS = [0x72a63b, 0x4d963e, 0x97bb42, 0x387b4e, 0xb4c958]

export function buildCottage(ctx: CoveModelContext, root: THREE.Group): void {
  const b = (c: number, p: Vec3, s: Vec3, r: Vec3 = [0, 0, 0]) => ctx.add(root, ctx.box, c, p, s, r)
  // Raised porch, individual floorboards and simple plaster masses.
  b(DARK_WOOD, [0, 0.14, 0.8], [5.6, 0.3, 5.6])
  for (let i = 0; i < 25; i++)
    b(i % 3 ? WOOD : LIGHT_WOOD, [-2.65 + i * 0.22, 0.33, 0.8], [0.2, 0.12, 5.55])
  b(0xf1e8cf, [0, 1.8, -0.4], [4.7, 2.9, 3.45])
  const gable = new THREE.Shape().moveTo(-2.35, 0).lineTo(2.35, 0).lineTo(0, 1.8).closePath()
  const g = ctx.geometry(new THREE.ExtrudeGeometry(gable, { depth: 3.45, bevelEnabled: false }))
  ctx.add(root, g, 0xf1e8cf, [0, 3.25, -2.125])
  const pitch = Math.atan2(1.8, 2.35)
  for (const side of [-1, 1]) {
    b(DARK_WOOD, [side * 1.3, 4.02, -0.4], [3.3, 0.14, 4.25], [0, 0, -side * pitch])
    for (let row = 0; row < 9; row++)
      for (let tile = 0; tile < 13; tile++) {
        const x = (row + 0.45) * 0.3
        b(
          [0xc17b36, 0xd7974b, 0xb86c33, 0xd18b3e][(row * 7 + tile * 3) % 4]!,
          [side * x, 5.13 - x * Math.tan(pitch), -2.45 + tile * 0.33 + (row % 2) * 0.06],
          [0.38, 0.095, 0.315],
          [0, 0, -side * pitch],
        )
      }
    b(LIGHT_WOOD, [side * 1.34, 4.13, 1.76], [3.36, 0.19, 0.15], [0, 0, -side * pitch])
  }
  b(0xc6b8a0, [-1.35, 5, -1.15], [0.63, 1.7, 0.65])
  b(0x645647, [-1.35, 5.88, -1.15], [0.48, 0.03, 0.48])
  b(0xe0d5bf, [-1.35, 5.86, -1.15], [0.79, 0.12, 0.78])
  b(0x625549, [0.3, 1.5, 1.34], [0.95, 2.25, 0.04])
  b(0x34877b, [0.3, 1.42, 1.4], [0.75, 2.05, 0.09])
  for (let i = 0; i < 4; i++) b(0x5ba597, [0.06 + i * 0.16, 1.4, 1.46], [0.03, 1.94, 0.04])
  ctx.add(root, ctx.round, 0xf4c563, [0.55, 1.4, 1.54], [0.065, 0.065, 0.065])
  for (const x of [-1.4, 1.65]) {
    b(0x315d64, [x, 2.03, 1.36], [0.72, 1, 0.07])
    for (const offset of [-0.43, 0.43]) b(0x78a381, [x + offset, 2, 1.43], [0.18, 1.14, 0.13])
    b(LIGHT_WOOD, [x, 1.46, 1.45], [1.08, 0.12, 0.2])
    b(0xd0caae, [x, 2, 1.43], [0.06, 0.97, 0.08])
  }
  // Round attic window, open pergola and striped cast shadows.
  for (const z of [-1.15, 0.35]) {
    b(0x47757b, [2.38, 2.03, z], [0.06, 1.02, 0.7])
    for (const edge of [-0.42, 0.42]) b(0x80a283, [2.43, 2.03, z + edge], [0.14, 1.14, 0.15])
    b(LIGHT_WOOD, [2.44, 1.46, z], [0.22, 0.11, 1.04])
  }
  ctx.add(root, ctx.ring, 0xc2b3c0, [0, 3.78, 1.66], [0.34, 0.34, 0.34])
  ctx.add(root, ctx.round, 0x53768a, [0, 3.78, 1.64], [0.28, 0.28, 0.035])
  for (const x of [-2.55, 2.55]) {
    b(DARK_WOOD, [x, 1.65, 3.25], [0.19, 2.8, 0.19])
    b(LIGHT_WOOD, [x, 3.1, 2.25], [0.22, 0.2, 2.9])
    ctx.beam(root, [x, 2.3, 3.25], [x, 3.08, 2.65], 0.065, LIGHT_WOOD)
  }
  b(LIGHT_WOOD, [0, 3.04, 3.28], [5.5, 0.21, 0.2])
  for (let i = 0; i < 17; i++) b(LIGHT_WOOD, [-2.65 + i * 0.33, 3.23, 2.4], [0.12, 0.13, 2.8])
  for (let i = 0; i < 3; i++) b(WOOD, [0.2, 0.26 - i * 0.17, 3.65 + i * 0.32], [2, 0.17, 0.45])
  for (let i = 0; i < 45; i++) {
    const t = i / 44
    const x = -2.55 + t * 5.1
    const y = 3.32 + Math.sin(t * 12) * 0.12
    ctx.add(root, ctx.round, GREENS[i % 5]!, [x, y, 3.3 + Math.sin(i) * 0.16], [0.19, 0.08, 0.14])
    if (i % 5 === 0) ctx.add(root, ctx.round, 0xdd84ae, [x, y + 0.1, 3.42], [0.1, 0.13, 0.1])
  }
  // Leaning surfboard, bench, striped textile, cushions and table.
  ctx.add(root, ctx.round, 0x59b9ad, [-2, 1.23, 2.1], [0.32, 1.04, 0.09], [0.1, 0, -0.17])
  b(0xf5e6ba, [-2, 1.25, 2.2], [0.07, 1.7, 0.025], [0.1, 0, -0.17])
  b(DARK_WOOD, [1.65, 0.63, 2.5], [1.3, 0.13, 0.55])
  for (const x of [1.2, 2.1]) b(DARK_WOOD, [x, 0.42, 2.5], [0.13, 0.4, 0.4])
  b(0xd17d74, [1.65, 0.73, 2.5], [1.15, 0.09, 0.57])
  for (let i = 0; i < 5; i++) b(0xeee1b8, [1.2 + i * 0.22, 0.783, 2.5], [0.045, 0.015, 0.56])
  ctx.add(root, ctx.round, 0xddd9bc, [1.3, 0.9, 2.4], [0.24, 0.11, 0.2])
  b(WOOD, [-0.9, 0.85, 2.75], [0.75, 0.09, 0.6])
  b(DARK_WOOD, [-0.9, 0.56, 2.75], [0.09, 0.55, 0.09])
  ctx.add(root, ctx.cylinder, 0xeddfbb, [-0.8, 0.98, 2.7], [0.085, 0.18, 0.085])
}

export function buildJetty(ctx: CoveModelContext, root: THREE.Group): void {
  for (let i = 0; i < 30; i++)
    ctx.add(root, ctx.box, i % 4 ? WOOD : LIGHT_WOOD, [0, 0.78, i * 0.24], [1.9, 0.14, 0.22])
  for (const x of [-0.78, 0.78])
    ctx.add(root, ctx.box, DARK_WOOD, [x, 0.57, 3.5], [0.16, 0.27, 7.3])
  for (let i = 0; i < 12; i++)
    ctx.add(
      root,
      ctx.box,
      i % 3 ? WOOD : LIGHT_WOOD,
      [0, 0.78, 7.15 + i * 0.23],
      [3.55, 0.14, 0.215],
    )
  for (const x of [-1, 1])
    for (const z of [0.2, 2.5, 4.8, 7]) {
      ctx.add(root, ctx.cylinder, DARK_WOOD, [x, 0.05, z], [0.12, 3.3, 0.12])
      ctx.add(root, ctx.cylinder, LIGHT_WOOD, [x, 1.71, z], [0.17, 0.1, 0.17])
      if (z < 7)
        for (let j = 0; j < 7; j++) {
          const a = j / 7,
            b = (j + 1) / 7
          ctx.beam(
            root,
            [x, 1.55 - Math.sin(a * Math.PI) * 0.2, z + a * 2.3],
            [x, 1.55 - Math.sin(b * Math.PI) * 0.2, z + b * 2.3],
            0.025,
            0xe0c899,
          )
        }
    }
  for (const x of [-1.65, 1.65])
    for (const z of [7.2, 9.6]) {
      ctx.add(root, ctx.cylinder, DARK_WOOD, [x, -0.1, z], [0.15, 3.8, 0.15])
      buildLantern(ctx, root, x, 0.78, z)
    }
}

function buildLantern(
  ctx: CoveModelContext,
  root: THREE.Group,
  x: number,
  y: number,
  z: number,
): void {
  ctx.add(root, ctx.cylinder, DARK_WOOD, [x, y + 0.7, z], [0.07, 1.4, 0.07])
  ctx.add(root, ctx.box, 0x514736, [x, y + 1.64, z], [0.4, 0.09, 0.4])
  ctx.add(root, ctx.box, 0x514736, [x, y + 1.17, z], [0.35, 0.08, 0.35])
  ctx.add(root, ctx.box, 0xffd890, [x, y + 1.4, z], [0.24, 0.38, 0.24], [0, 0, 0], ctx.glow)
  for (const dx of [-0.15, 0.15])
    for (const dz of [-0.15, 0.15])
      ctx.add(root, ctx.box, 0x514736, [x + dx, y + 1.4, z + dz], [0.035, 0.45, 0.035])
}

export function buildPalms(ctx: CoveModelContext, root: THREE.Group, secondary = false): void {
  const trees = secondary
    ? [
        [-2.8, -1, 6.8, 0.5],
        [1.9, -2.4, 5.8, 2.6],
        [0.2, 2, 4.8, -0.6],
      ]
    : [
        [-2, -1, 8.3, 0.5],
        [3.3, -2.8, 7.2, 2.6],
        [-3.7, 4.6, 6.8, 0.2],
        [8, -1.5, 5.8, 2.5],
        [-2.5, -3.6, 5.1, -1.4],
      ]
  for (const [index, tree] of trees.entries()) {
    const [x, z, height, direction] = tree as [number, number, number, number]
    const base = 0
    ctx.onGround(x, z, () => {
      const bendX = Math.cos(direction) * 1.25,
        bendZ = Math.sin(direction) * 1.25
      for (let j = 0; j < 19; j++) {
        const a = j / 19,
          b = (j + 1) / 19
        ctx.beam(
          root,
          [x + bendX * a * a, base + height * a, z + bendZ * a * a],
          [x + bendX * b * b, base + height * b, z + bendZ * b * b],
          0.34 - a * 0.14,
          j % 3 ? 0xa9986b : 0xc4b589,
        )
      }
      const crown: Vec3 = [x + bendX, base + height, z + bendZ]
      for (let j = 0; j < 16; j++) {
        const tier = Math.floor(j / 8)
        const angle = ((j % 8) * Math.PI * 2) / 8 + index * 0.7 + tier * 0.39
        const length = (tier ? 3.05 : 3.65) + random(j + index * 11) * 0.65
        ctx.add(
          root,
          ctx.leaf,
          GREENS[j % 5]!,
          crown,
          [length, length, length * 1.4],
          [0, angle, tier ? 0.62 : -0.04],
          ctx.foliage,
        )
      }
      for (let j = 0; j < 3; j++)
        ctx.add(
          root,
          ctx.round,
          0x918754,
          [crown[0] + Math.cos(j * 2) * 0.22, crown[1] - 0.2, crown[2] + Math.sin(j * 2) * 0.22],
          [0.22, 0.25, 0.22],
        )
    })
  }
}

function shrub(
  ctx: CoveModelContext,
  root: THREE.Group,
  x: number,
  z: number,
  scale: number,
  seed: number,
  y: number,
): void {
  for (let i = 0; i < 12; i++) {
    const tier = Math.floor(i / 4),
      length = scale * (1.15 - tier * 0.16)
    const angle = i * 2.4 + seed
    ctx.add(
      root,
      ctx.gardenLeaf,
      GREENS[(i + seed) % 5]!,
      [x, y + tier * scale * 0.43, z],
      [length, length, length * 2.2],
      [0, angle, 0.25 + tier * 0.22 + random(i + seed) * 0.2],
      ctx.foliage,
    )
  }
}

function flowerGeometry(ctx: CoveModelContext): THREE.BufferGeometry {
  // Five cupped petals, not spherical berries. One shared geometry for all blooms.
  const petals: number[] = []
  for (let petal = 0; petal < 5; petal++) {
    const a = (petal * Math.PI * 2) / 5
    const point = (theta: number): number[] => {
      const radial = 0.16 + 0.15 * Math.cos(theta),
        lateral = 0.115 * Math.sin(theta)
      return [
        Math.cos(a) * radial - Math.sin(a) * lateral,
        0.025 + 0.05 * Math.cos(theta),
        Math.sin(a) * radial + Math.cos(a) * lateral,
      ]
    }
    for (let j = 0; j < 8; j++)
      petals.push(
        Math.cos(a) * 0.16,
        0.015,
        Math.sin(a) * 0.16,
        ...point((j * Math.PI) / 4),
        ...point(((j + 1) * Math.PI) / 4),
      )
  }
  const bloom = ctx.geometry(new THREE.BufferGeometry())
  bloom.setAttribute('position', new THREE.Float32BufferAttribute(petals, 3))
  bloom.computeVertexNormals()
  bloom.name = 'Five-petal tropical flower'
  return bloom
}

export function buildGardenPlants(
  ctx: CoveModelContext,
  root: THREE.Group,
  variant = 'house',
): void {
  const bloom = flowerGeometry(ctx)
  const centres =
    variant === 'house'
      ? [
          [-5.5, -1, 1.9],
          [3, -4.5, 1.8],
          [-4.5, 3.2, 1.6],
          [0.5, -5.8, 1.4],
        ]
      : variant === 'board'
        ? [
            [0, 0, 1.7],
            [1.2, -1.5, 1],
          ]
        : [
            [0, 0, 1.25],
            [-1.3, 0.5, 1],
          ]
  for (const [k, c] of centres.entries())
    for (let i = 0; i < 11; i++) {
      const angle = random(i * 11 + k * 100) * Math.PI * 2
      const radius = Math.sqrt(random(i * 17 + k * 30)) * c[2]!
      const x = c[0]! + Math.cos(angle) * radius,
        z = c[1]! + Math.sin(angle) * radius
      const y = 0
      ctx.onGround(x, z, () => {
        const plantScale =
          (0.65 + random(i * 31 + k) * 0.65) * (variant === 'board' && k === 0 ? 0.75 : 1)
        shrub(ctx, root, x, z, plantScale, i + k, y)
        if (i % 2 === 0)
          for (let f = 0; f < 2; f++) {
            const fx = x + Math.cos(f * 2.4 + i) * 0.24,
              fz = z + Math.sin(f * 2.4 + i) * 0.24
            const fy = y + plantScale * (0.95 + random(f + i) * 0.25),
              size = 0.8 + random(i + f + k) * 0.5
            ctx.add(
              root,
              bloom,
              [0xe76990, 0xefb6bd, 0xc9477b, 0xf4d6a8][(i + f + k) % 4]!,
              [fx, fy, fz],
              [size, size, size],
              [0.12, f + i, 0.16],
              ctx.foliage,
            )
            ctx.add(root, ctx.cylinder, 0xf3c15a, [fx, fy + 0.035, fz], [0.068, 0.045, 0.068])
          }
      })
    }
}

export function buildGarden(ctx: CoveModelContext, root: THREE.Group): void {
  buildGardenPlants(ctx, root)
  // A meandering, deliberately empty approach through the garden.
  for (let i = 0; i < 11; i++) {
    const x = 0.1 + i * 0.46,
      z = 2.5 + i * 0.39
    ctx.onGround(x, z, () =>
      ctx.add(
        root,
        ctx.box,
        i % 3 ? 0xc6b999 : 0xd7caaa,
        [x, 0.055, z],
        [0.75, 0.11, 0.4],
        [0, 0.35 + random(i) * 0.3, 0],
      ),
    )
  }
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4,
      r = 6 + random(i * 3) * 1.5
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r * 0.8
    ctx.onGround(x, z, () =>
      ctx.add(
        root,
        ctx.rock,
        i % 2 ? 0xb7b296 : 0xa4a68e,
        [x, 0.17, z],
        [0.2 + random(i) * 0.3, 0.2 + random(i * 2) * 0.3, 0.3],
        [i, i * 2, 0],
      ),
    )
  }
  buildNoticeboard(ctx, root)
  buildAnchorRocks(ctx, root)
  // A separate outdoor rest nook; the small porch seat is retained as well.
  ctx.onGround(0.5, 4.3, () => {
    for (const x of [-0.35, 1.35])
      for (const z of [4, 4.6]) ctx.add(root, ctx.box, DARK_WOOD, [x, 0.32, z], [0.12, 0.65, 0.12])
    for (let i = 0; i < 4; i++)
      ctx.add(root, ctx.box, LIGHT_WOOD, [0.5, 0.7, 3.95 + i * 0.19], [2.1, 0.12, 0.16])
    for (let i = 0; i < 3; i++)
      ctx.add(root, ctx.box, WOOD, [0.5, 0.92 + i * 0.2, 3.83], [2.1, 0.15, 0.1])
    for (const x of [-0.55, 1.55]) ctx.add(root, ctx.box, WOOD, [x, 0.95, 4.28], [0.12, 0.12, 0.95])
    ctx.add(root, ctx.round, 0xf0e6ce, [0.05, 0.92, 4.25], [0.29, 0.23, 0.23])
    ctx.add(root, ctx.round, 0x2c9d9e, [0.65, 0.89, 4.35], [0.24, 0.2, 0.22])
    ctx.add(root, ctx.box, 0xc96849, [1, 0.81, 4.5], [0.5, 0.04, 0.85])
    ctx.add(root, ctx.box, 0xc96849, [1, 0.55, 4.91], [0.5, 0.55, 0.04])
  })
  for (const [x, z] of [
    [3, 3.7],
    [5.8, 2],
  ])
    ctx.onGround(x!, z!, () => buildLantern(ctx, root, x!, 0, z!))
  // Harbour sign retained at the open sand approach.
  ctx.add(root, ctx.box, DARK_WOOD, [3.9, 1.65, 3.4], [0.12, 1.55, 0.12])
  ctx.add(root, ctx.box, WOOD, [3.9, 2.35, 3.4], [1.5, 0.58, 0.14])
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 192
    const g = canvas.getContext('2d')!
    g.fillStyle = '#ae804b'
    g.fillRect(0, 0, 512, 192)
    g.fillStyle = '#fff1cc'
    g.textAlign = 'center'
    g.font = 'bold 46px Georgia'
    g.fillText('CORAL COVE', 256, 85)
    g.font = '23px Georgia'
    g.fillText('slow days · salt air', 256, 135)
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    ctx.textures.add(tex)
    const mat = ctx.material(new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }))
    const sign = new THREE.Mesh(ctx.geometry(new THREE.PlaneGeometry(1.42, 0.53)), mat)
    sign.position.set(3.9, 2.35, 3.48)
    root.add(sign)
  }
}

export function buildReef(ctx: CoveModelContext, root: THREE.Group, seed: number): void {
  const colors = [0xc387b1, 0x827fb1, 0xc3bd67, 0x79b5a2, 0xce986e, 0x5f9ca4]
  // Individual mini-clusters, with exposed sand between five silhouettes.
  const secondary = root.userData.sceneElementId === 'cove-reef-secondary'
  const count = secondary ? 60 : 35
  root.userData.reefPatchCount = count
  for (let i = 0; i < count; i++) {
    // A stratified crescent follows the shore instead of forming a rectangular
    // nursery block. Local +X points inward; a narrow irregular depth band and
    // staggered gaps keep all five silhouettes legible at the same instance cost.
    let z = (((i % 25) + random(i * 31 + seed) * 0.6) / 25 - 0.5) * 15
    let x = z * z * 0.038 - 1.1 + (random(i * 13 + seed) - 0.5) * 1.9
    if (i >= 25) {
      if (secondary) {
        const placement = CORAL_COVE_LANDMARKS.find((p) => p.id === 'cove-reef-secondary')!
        const patch = Math.floor((i - 25) / 5),
          within = (i - 25) % 5
        const [wx, wz] = shorePoint(
          patch * 2.39996 + (within - 2) * 0.085,
          COVE_ISLANDS[1],
          3 + random(patch * 71) * 4.8 + (within % 3) * 0.5,
        )
        const dx = wx - placement.position[0],
          dz = wz - placement.position[2],
          a = placement.rotationY
        x = dx * Math.cos(a) - dz * Math.sin(a)
        z = dx * Math.sin(a) + dz * Math.cos(a)
      } else x -= 3 + random(i * 91 + seed) * 4
    }
    const y = 0.08
    ctx.onGround(
      x,
      z,
      () => {
        const scale = 0.42 + random(i * 43 + seed) * 0.45
        const color = colors[(i + seed) % colors.length]!
        if (i % 3 === 0)
          ctx.add(
            root,
            ctx.sphere,
            0x78988c,
            [x, y - 0.13, z],
            [scale * 1.2, 0.23, scale * 0.8],
            [0.2, i, 0.15],
          )
        switch (i % 5) {
          case 0: // Stacked plates, pale rim, slender stems.
            for (let j = 0; j < 3; j++) {
              ctx.add(
                root,
                ctx.cylinder,
                color,
                [x, y + j * 0.23 + 0.15, z],
                [scale * (1 - j * 0.17), 0.08, scale * (1 - j * 0.17)],
              )
              if (j === 2)
                ctx.add(
                  root,
                  ctx.reefRim,
                  0xc4d3b4,
                  [x, y + j * 0.23 + 0.19, z],
                  [scale * (0.9 - j * 0.15), scale * (0.9 - j * 0.15), 0.2],
                  [Math.PI / 2, 0, 0],
                )
            }
            break
          case 1: // Hollow sponge mouths, not solid cone tips.
            for (let j = 0; j < 4; j++) {
              const dx = Math.cos(j * 2.4) * scale * 0.6,
                dz = Math.sin(j * 2.4) * scale * 0.6
              const h = scale * (0.65 + random(j + i) * 0.8)
              ctx.add(
                root,
                ctx.tube,
                color,
                [x + dx, y + h * 0.5, z + dz],
                [scale * 0.25, h, scale * 0.25],
                [0, 0, 0],
                ctx.foliage,
              )
              ctx.add(
                root,
                ctx.reefLobe,
                0x356e76,
                [x + dx, y + h - 0.08, z + dz],
                [scale * 0.15, 0.018, scale * 0.15],
              )
            }
            break
          case 2: // Branching fan, recursive silhouette in a broad plane.
            for (let j = 0; j < 5; j++) {
              const dx = (j - 2) * scale * 0.38
              const top: Vec3 = [
                x + dx,
                y + scale * (1.25 - Math.abs(j - 2) * 0.18),
                z + Math.sin(j) * 0.15,
              ]
              ctx.beam(root, [x, y, z], top, 0.045, color)
              for (const s of [-1, 1])
                ctx.beam(
                  root,
                  [top[0] * 0.5 + x * 0.5, top[1] - 0.2, top[2]],
                  [top[0] + s * 0.17, top[1] + 0.22, top[2]],
                  0.025,
                  color,
                )
            }
            break
          case 3: // Cauliflower dome, readable rounded lobes.
            for (let j = 0; j < 9; j++)
              ctx.add(
                root,
                ctx.reefLobe,
                color,
                [
                  x + Math.cos(j * 2.4) * scale * 0.43,
                  y + 0.2 + random(j + i) * scale * 0.45,
                  z + Math.sin(j * 2.4) * scale * 0.43,
                ],
                [scale * 0.38, scale * 0.36, scale * 0.38],
              )
            break
          default: // Tiered rosette with curved flaring tips, distinct from plates and fans.
            for (let j = 0; j < 12; j++)
              ctx.add(
                root,
                ctx.shrubLeaf,
                color,
                [x, y + Math.floor(j / 4) * scale * 0.25, z],
                [scale * (1.1 - Math.floor(j / 4) * 0.18), scale, scale * 1.3],
                [0, j * 2.4, 0.4 + Math.floor(j / 4) * 0.18],
                ctx.foliage,
              )
        }
        // Five narrow blades per patch; density comes from many irregular patches.
        // This improves the underwater silhouette and saves geometry for the second island.
        for (let j = 0; j < 5; j++)
          ctx.add(
            root,
            ctx.shrubLeaf,
            [0x4b9290, 0x65a393, 0x367d80][j % 3]!,
            [x + scale + Math.cos(j * 2.4) * 0.22, y, z + Math.sin(j * 2.4) * 0.22],
            [0.5 + random(i + j) * 0.45, 0.6, 0.35],
            [0, j * 2.4, 1.05],
            ctx.foliage,
          )
      },
      -0.7,
    )
  }
}

/** A sheltered green board, not a second cottage or a gameplay task surface. */
export function buildNoticeboard(ctx: CoveModelContext, root: THREE.Group): void {
  const x = 5.8,
    z = 0.3
  ctx.onGround(x, z, () => {
    for (const side of [-1, 1]) {
      ctx.add(root, ctx.box, DARK_WOOD, [x + side * 0.95, 1.25, z], [0.16, 2.5, 0.16])
      ctx.add(
        root,
        ctx.box,
        LIGHT_WOOD,
        [x + side * 0.56, 2.6, z],
        [1.25, 0.16, 0.95],
        [0, 0, -side * 0.28],
      )
    }
    ctx.add(root, ctx.box, LIGHT_WOOD, [x, 1.55, z], [2.05, 1.65, 0.15])
    ctx.add(root, ctx.box, 0x347e73, [x, 1.55, z + 0.095], [1.78, 1.37, 0.05])
    ctx.add(root, ctx.round, 0xe3d39b, [x, 1.62, z + 0.14], [0.5, 0.5, 0.025])
    ctx.add(root, ctx.round, 0x729d60, [x, 1.62, z + 0.17], [0.4, 0.4, 0.025])
    for (const side of [-1, 1]) {
      ctx.add(root, ctx.round, 0xf3e8bd, [x + side * 0.15, 1.73, z + 0.21], [0.06, 0.075, 0.025])
      shrub(ctx, root, x + side * 1.05, z + 0.25, 0.85, side + 5, 0)
    }
    ctx.add(root, ctx.box, 0xf3e8bd, [x, 1.43, z + 0.21], [0.26, 0.05, 0.025])
  })
}

export function buildAnchorRocks(ctx: CoveModelContext, root: THREE.Group): void {
  const x = 3.7,
    z = -5.2
  ctx.onGround(x, z, () => {
    ctx.add(root, ctx.rock, 0xc4c0a1, [x, 0.95, z], [1.35, 1.5, 1.15], [0.1, 0.35, 0.12])
    ctx.add(root, ctx.rock, 0xd6d0ac, [x - 0.35, 2.2, z - 0.1], [0.95, 0.9, 0.8], [0.1, 0.9, 0.1])
    ctx.add(root, ctx.rock, 0xaaa98d, [x + 1.2, 0.45, z + 0.1], [0.9, 0.7, 0.8], [0, 1.4, 0])
    const metal = 0xad6638
    ctx.beam(root, [x - 0.25, 2.65, z + 0.55], [x - 0.6, 4.85, z + 0.55], 0.09, metal)
    ctx.beam(root, [x - 1, 4.35, z + 0.55], [x + 0.03, 4.6, z + 0.55], 0.085, metal)
    // Ring assembled from the existing cylinder batch to avoid a new draw/material.
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5,
        b = ((i + 1) * Math.PI) / 5
      ctx.beam(
        root,
        [x - 0.65 + Math.cos(a) * 0.2, 5.01 + Math.sin(a) * 0.24, z + 0.55],
        [x - 0.65 + Math.cos(b) * 0.2, 5.01 + Math.sin(b) * 0.24, z + 0.55],
        0.055,
        metal,
      )
    }
    for (const side of [-1, 1]) {
      ctx.beam(
        root,
        [x - 0.25, 2.65, z + 0.55],
        [x - 0.25 + side * 0.65, 2.95, z + 0.55],
        0.09,
        metal,
      )
      ctx.beam(
        root,
        [x - 0.25 + side * 0.65, 2.95, z + 0.55],
        [x - 0.25 + side * 0.7, 3.28, z + 0.55],
        0.1,
        metal,
      )
    }
  })
}

/** Naturally sparse second island; all coordinates are local and keep tree size unchanged. */
export function buildSecondaryIsland(ctx: CoveModelContext, root: THREE.Group): void {
  buildPalms(ctx, root, true)
  const bloom = flowerGeometry(ctx)
  for (let i = 0; i < 32; i++) {
    const angle = i * 2.4,
      r = 1.2 + random(i * 9) * 3.2
    const x = Math.cos(angle) * r,
      z = Math.sin(angle) * r * 0.7
    ctx.onGround(x, z, () => {
      shrub(ctx, root, x, z, 0.55 + random(i * 3) * 0.5, i, 0)
      if (i % 3 === 0) {
        ctx.add(root, bloom, 0xe697b5, [x, 0.48, z], [1, 1, 1], [0.12, i, 0.16], ctx.foliage)
        ctx.add(root, ctx.cylinder, 0xf3c15a, [x, 0.515, z], [0.065, 0.045, 0.065])
      }
      if (i % 4 === 0)
        ctx.add(
          root,
          ctx.rock,
          i % 8 ? 0xb9b59b : 0xd0c7a7,
          [x + 0.5, 0.25, z],
          [0.65, 0.5, 0.6],
          [0, i, 0],
        )
    })
  }
}

export function buildBoat(ctx: CoveModelContext, root: THREE.Group) {
  const p: number[] = [],
    idx: number[] = []
  const outline = [
    [0, 1.65],
    [0.55, 1.05],
    [0.65, 0.3],
    [0.57, -1.1],
    [-0.57, -1.1],
    [-0.65, 0.3],
    [-0.55, 1.05],
  ]
  for (const [scale, y] of [
    [0.55, -0.18],
    [1, 0.4],
    [0.83, 0.4],
    [0.7, 0.05],
  ]) {
    for (const [x, z] of outline) p.push(x! * scale!, y!, z! * scale!)
  }
  for (let r = 0; r < 3; r++)
    for (let i = 0; i < 7; i++) {
      const a = r * 7 + i,
        b = r * 7 + ((i + 1) % 7)
      idx.push(a, b, a + 7, b, b + 7, a + 7)
    }
  const hull = ctx.geometry(new THREE.BufferGeometry())
  hull.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  hull.setIndex(idx)
  hull.computeVertexNormals()
  ctx.add(root, hull, 0xf2e9cf, [0, 0, 0], [1, 1, 1], [0, 0, 0], ctx.foliage)
  ctx.add(root, ctx.box, WOOD, [0, 0.045, 0], [0.87, 0.07, 1.78])
  for (const z of [-0.65, 0.25, 0.9])
    ctx.add(root, ctx.box, 0x4eaaa0, [0, 0.29, z], [0.97, 0.14, 0.26])
  ctx.add(root, ctx.box, 0x435558, [0, 0.18, -1.28], [0.32, 0.52, 0.35])
  ctx.beam(root, [0, 0.4, 1.4], [0, 1.5, 1.4], 0.025, WOOD)
  const flagGeometry = ctx.geometry(new THREE.PlaneGeometry(0.48, 0.3, 12, 4))
  const flagMaterial = ctx.material(
    new THREE.MeshStandardMaterial({
      color: 0xe85d46,
      side: THREE.DoubleSide,
      roughness: 0.9,
    }),
  )
  const flag = new THREE.Mesh(flagGeometry, flagMaterial)
  flag.name = 'Fluttering bow pennant'
  flag.position.set(0, 1.31, 1.4)
  root.add(flag)
  const vertices = flagGeometry.attributes.position!
  const rest = Float32Array.from(vertices.array)
  return (time: number, speed: number, heading: number) => {
    // Apparent wind combines a steady world breeze with the boat's forward motion.
    const windX = Math.cos(heading) * 0.6 - Math.sin(heading) * 0.25
    const windZ = Math.sin(heading) * 0.6 + Math.cos(heading) * 0.25 - speed
    flag.rotation.y = Math.atan2(-windZ, windX)
    const strength = Math.min(1, Math.abs(speed) / 3)
    for (let i = 0; i < vertices.count; i++) {
      const u = (rest[i * 3]! + 0.24) / 0.48
      vertices.setXYZ(
        i,
        u * 0.48,
        rest[i * 3 + 1]! - u * 0.075 * (1 - strength) + Math.sin(time * 5 - u * 7) * u * 0.018,
        Math.sin(time * (6 + strength * 5) - u * 9) * u * (0.025 + strength * 0.065),
      )
    }
    vertices.needsUpdate = true
    flagGeometry.computeVertexNormals()
  }
}
