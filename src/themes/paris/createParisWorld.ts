import * as THREE from 'three'

import type { WorldDefinition, WorldRuntime } from '../types'
import { placeLandmark } from '../shared/landmarkPlacement'

/**
 * Paris art direction palette.
 *
 * The scene is keyed on three ideas: warm cream *pierre de taille* limestone,
 * the blue-grey zinc roofs that give the city its silhouette, and the
 * `BLEU / BLANC / ROUGE` tricolour used as the accent that repeats through
 * flags, parterres, awnings, bunting and boats. Greens are deliberately
 * fresher than a naturalistic park so the tricolour still reads against them.
 */
const BLEU = 0x0b4ea2
const BLANC = 0xf6f5f1
const ROUGE = 0xe0323c
const LIMESTONE = 0xefe1c4
const LIMESTONE_SHADE = 0xdccdaa
const ZINC = 0x9db0bd
const GOLD = 0xd8a94e
const BLOSSOM_PINK = 0xeda2ba
const BLOSSOM_CREAM = 0xf3cbb6

const register = <T extends THREE.Object3D>(object: T, id: string): T => {
  object.userData.sceneElementId = id
  return object
}

/**
 * Mown-stripe lawn texture.
 *
 * A flat green plate this large reads as dead space from the game's near
 * top-down camera. Broad alternating mow bands with a faint gravel fleck give
 * the park a groundskeeper's grain without competing with anything the player
 * builds on top. Falls back to a plain colour where there is no DOM (tests).
 */
function createLawnMaterial(): THREE.MeshStandardMaterial {
  const base = 0x92cc76
  if (typeof document === 'undefined')
    return new THREE.MeshStandardMaterial({ color: base, roughness: 0.94 })
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) return new THREE.MeshStandardMaterial({ color: base, roughness: 0.94 })
  context.fillStyle = '#92cc76'
  context.fillRect(0, 0, size, size)
  context.fillStyle = '#8cc770'
  for (let y = 0; y < size; y += 64) context.fillRect(0, y, size, 32)
  context.fillStyle = 'rgba(168, 216, 138, 0.35)'
  for (let index = 0; index < 400; index += 1) {
    const x = (index * 61) % size
    const y = (index * 37) % size
    context.fillRect(x, y, 2, 2)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(9, 7)
  texture.anisotropy = 8
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.94 })
}

/**
 * 本次建造过程中共享的材质与几何体。
 *
 * **背景**：`box()` 原先每次调用都 `new` 一份几何体和材质。它是这个文件里最常用的
 * 构件辅助（41 处调用，多数还在循环里），于是巴黎以 280 个 Mesh 用掉 227 个材质、
 * 334 个几何体收场——其余五个主题是 36–84 个材质。这违反
 * `建模视觉升级实施计划` §8.2「同一物种……不能为每个实例创建独立材质」，也让驱动层
 * 完全没法合批。
 *
 * **为什么是「每次建造重置」而不是模块级常驻**：`SceneManager.dispose()` 会遍历场景
 * 把材质和几何体逐个 dispose。常驻缓存会在主题切换后，把已经 dispose 掉的 GPU 资源
 * 发给下一个世界。缓存的生命周期必须和世界一致。
 *
 * **为什么用模块级变量而不是给 `box()` 加参数**：`createParisWorld()` 是同步构建的，
 * 同一时刻只有一个 build 在跑；给 41 个调用点各加一个参数只会把真正的改动淹掉。
 */
let sharedBoxMaterials = new Map<string, THREE.MeshStandardMaterial>()
let sharedBoxGeometries = new Map<string, THREE.BoxGeometry>()

/** 在每次 `createParisWorld()` 开头调用，切断与上一个世界的资源牵连。 */
function resetSharedBoxCaches(): void {
  sharedBoxMaterials = new Map()
  sharedBoxGeometries = new Map()
  sharedBannerMaterial = null
}

/**
 * 按尺寸复用几何体。**刻意按精确尺寸建键，而不是共享一个单位立方体再靠 scale 拉伸**
 * ——后者能把几何体压到 1 个，但会改变每个盒子的变换语义，而这轮改动要保证像素级
 * 零变化。等视觉验收完再考虑。
 */
function boxGeometry(size: readonly [number, number, number]): THREE.BoxGeometry {
  const key = size.join('x')
  const cached = sharedBoxGeometries.get(key)
  if (cached) return cached
  const geometry = new THREE.BoxGeometry(...size)
  sharedBoxGeometries.set(key, geometry)
  return geometry
}

/**
 * 参数相同就复用同一个 `MeshStandardMaterial`。
 *
 * ⚠ **有三类材质绝不能走这里**，它们在运行时被就地改写，共享会把改动漏给无关物体：
 *
 * 1. **发光件**：`StreetlightGlowController` 按材质身份改写 `emissiveIntensity`
 *    （见该文件 129 行）。凡是挂 `userData.isLampBulb` 或 `isStreetlightGlowSurface`
 *    的物体，其材质共享出去就会让别的东西也在夜里亮起来。
 * 2. **季节染色件**：草坪与树冠进了 `seasonalMaterials`，`SeasonTintController` 会
 *    `material.color.copy(base).multiply(tint)`。共享等于把秋色刷到不该变色的东西上。
 * 3. **河面**：`update()` 每帧改它的 `opacity`。
 *
 * 判断标准很简单：**这个材质创建之后还会不会被写**。会写就 `new`，不会写就共享。
 */
function sharedStandard(
  params: THREE.MeshStandardMaterialParameters & { color: number },
): THREE.MeshStandardMaterial {
  const key = JSON.stringify(
    Object.entries(params)
      .filter(([, value]) => value !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  )
  const cached = sharedBoxMaterials.get(key)
  if (cached) return cached
  const material = new THREE.MeshStandardMaterial(params)
  sharedBoxMaterials.set(key, material)
  return material
}

function boxMaterial(color: number, roughness: number): THREE.MeshStandardMaterial {
  return sharedStandard({ color, roughness })
}

function box(
  size: readonly [number, number, number],
  color: number,
  position: readonly [number, number, number],
  roughness = 0.82,
): THREE.Mesh {
  const mesh = new THREE.Mesh(boxGeometry(size), boxMaterial(color, roughness))
  mesh.position.set(...position)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/**
 * Sloped mansard roof over a rectangular footprint.
 *
 * A four-sided cylinder rotated 45° gives a square frustum; scaling the two
 * horizontal axes independently stretches it to any rectangle. Flat roof slabs
 * were what made the Louvre read as a warehouse from the game camera — the
 * inward slope is what says "Paris" at a glance.
 */
function mansardRoof(
  width: number,
  depth: number,
  height: number,
  color: number,
  taper = 0.62,
): THREE.Mesh {
  // The 45° turn is baked into the geometry, not the mesh: three.js applies
  // scale before rotation, so rotating the mesh would skew the footprint.
  const geometry = new THREE.CylinderGeometry(taper, 1, height, 4)
  geometry.rotateY(Math.PI / 4)
  const roof = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color, roughness: 0.68, metalness: 0.14 }),
  )
  // The turned cross-section is a square of side r*√2, so each axis scale is
  // the wanted span divided by that side.
  roof.scale.set(width / Math.SQRT2, 1, depth / Math.SQRT2)
  roof.castShadow = true
  roof.receiveShadow = true
  return roof
}

function beamBetween(
  start: THREE.Vector3,
  end: THREE.Vector3,
  radius: number,
  material: THREE.Material,
): THREE.Mesh {
  const direction = end.clone().sub(start)
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, direction.length(), 6),
    material,
  )
  beam.position.copy(start).add(end).multiplyScalar(0.5)
  beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize())
  beam.castShadow = true
  return beam
}

interface AnimatedScenery {
  root: THREE.Group
  update(elapsedGameSeconds: number): void
}

/**
 * Instanced field of fluttering `bleu-blanc-rouge` flags.
 *
 * Every flag is four instances (mast + three cloth bands) spread over four
 * `InstancedMesh` objects, so lining a whole avenue with flags costs four
 * draw calls instead of one per flag. The flutter is produced by re-composing
 * the cloth matrices each frame: each band is swung around its mast by an
 * angle that grows toward the free end, which reads as a travelling ripple
 * rather than a rigid plate rotating.
 */
function createTricolorFlagField(
  positions: readonly (readonly [x: number, z: number])[],
  groundY: number,
  options: { poleHeight?: number; clothLength?: number; facing?: number } = {},
): AnimatedScenery {
  const poleHeight = options.poleHeight ?? 6
  const clothLength = options.clothLength ?? 3.2
  const facing = options.facing ?? 0
  const bandLength = clothLength / 3
  const clothHeight = clothLength * 0.66
  const root = new THREE.Group()

  const masts = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.075, 0.1, poleHeight, 6),
    sharedStandard({ color: 0xe8e4da, roughness: 0.5, metalness: 0.3 }),
    positions.length,
  )
  const bands = [BLEU, BLANC, ROUGE].map(
    (color) =>
      new THREE.InstancedMesh(
        new THREE.BoxGeometry(bandLength, clothHeight, 0.05),
        sharedStandard({ color, roughness: 0.72, side: THREE.DoubleSide }),
        positions.length,
      ),
  )
  masts.castShadow = true
  bands.forEach((band) => {
    band.castShadow = true
  })

  const matrix = new THREE.Matrix4()
  const quaternion = new THREE.Quaternion()
  const unitScale = new THREE.Vector3(1, 1, 1)
  const axisY = new THREE.Vector3(0, 1, 0)
  positions.forEach(([x, z], index) => {
    matrix.compose(
      new THREE.Vector3(x, groundY + poleHeight / 2, z),
      new THREE.Quaternion(),
      unitScale,
    )
    masts.setMatrixAt(index, matrix)
  })
  masts.instanceMatrix.needsUpdate = true
  root.add(masts, ...bands)

  const clothTop = groundY + poleHeight - clothHeight * 0.62
  return {
    root,
    update(elapsedGameSeconds: number) {
      positions.forEach(([x, z], index) => {
        const phase = index * 1.37
        const swing = Math.sin(elapsedGameSeconds * 1.7 + phase) * 0.26
        bands.forEach((band, bandIndex) => {
          // Sway accumulates along the cloth so the tip travels farthest.
          const reach = (bandIndex + 0.5) / 3
          const angle = facing + swing * reach
          const distance = (bandIndex + 0.5) * bandLength
          quaternion.setFromAxisAngle(axisY, angle)
          matrix.compose(
            new THREE.Vector3(
              x + Math.cos(angle) * distance,
              clothTop + Math.sin(elapsedGameSeconds * 2.1 + phase + reach) * 0.06 * reach,
              z + Math.sin(angle) * distance,
            ),
            quaternion,
            unitScale,
          )
          band.setMatrixAt(index, matrix)
        })
      })
      bands.forEach((band) => {
        band.instanceMatrix.needsUpdate = true
      })
    },
  }
}

/**
 * Single-mesh `bleu-blanc-rouge` cloth, used everywhere a real flag is hung
 * flat: the Arc's vault, the Louvre's central pavilion, the park gate, boat
 * ensigns, bridge parapets.
 *
 * The stripes come from a three-column canvas texture rather than three boxes.
 * A box face maps the full 0..1 UV, so the same texture reads correctly whether
 * the long axis is X (drapes) or Z (parapet banners), and the whole scene's
 * tricolour cloth costs one object per banner instead of three. The texture is
 * built per call so a park teardown can never dispose another park's material.
 *
 * 2026-09-05：材质与那张纹理改为**每次建造一份**（而不是每面旗一份）。原先 13 面横幅
 * 各自建一个材质加一张 canvas 纹理，是巴黎材质与纹理数偏高的第二大来源（最大的是
 * `box()`）。上面这句「per call 才不会跨乐园 dispose」的顾虑仍然成立，只是现在由
 * `resetSharedBoxCaches()` 保证——缓存的生命周期和世界一致，不跨世界。
 */
let sharedBannerMaterial: THREE.MeshStandardMaterial | null = null

function bannerMaterial(): THREE.MeshStandardMaterial {
  if (sharedBannerMaterial) return sharedBannerMaterial
  const material = new THREE.MeshStandardMaterial({ color: BLANC, roughness: 0.74 })
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = 48
    canvas.height = 16
    const context = canvas.getContext('2d')
    if (context) {
      ;[BLEU, BLANC, ROUGE].forEach((color, index) => {
        context.fillStyle = `#${color.toString(16).padStart(6, '0')}`
        context.fillRect(index * 16, 0, 16, 16)
      })
      const texture = new THREE.CanvasTexture(canvas)
      texture.colorSpace = THREE.SRGBColorSpace
      texture.magFilter = THREE.NearestFilter
      material.map = texture
      material.color.set(0xffffff)
    }
  }
  sharedBannerMaterial = material
  return material
}

function createTricolorBanner(size: readonly [number, number, number]): THREE.Mesh {
  const banner = new THREE.Mesh(boxGeometry(size), bannerMaterial())
  banner.castShadow = true
  return banner
}

/**
 * Catenary `guinguette` light strings between the promenade lamps.
 *
 * The cable is one `LineSegments` and every bulb across every span is one
 * `InstancedMesh`, so the whole riverside gets its warm evening sparkle for
 * two objects. Bulbs carry `isLampBulb` so `StreetlightGlowController` fades
 * them in at dusk with the rest of the city lighting.
 */
function createFestoonLights(
  spans: readonly (readonly [x: number, z: number, length: number])[],
  height: number,
): THREE.Group {
  const root = new THREE.Group()
  const bulbsPerSpan = 7
  const sagDepth = 0.75
  const cablePoints: number[] = []
  const bulbPositions: THREE.Vector3[] = []
  for (const [x, z, length] of spans) {
    let previous: THREE.Vector3 | null = null
    for (let step = 0; step <= bulbsPerSpan + 1; step += 1) {
      const t = step / (bulbsPerSpan + 1)
      const point = new THREE.Vector3(
        x + (t - 0.5) * length,
        height - Math.sin(t * Math.PI) * sagDepth,
        z,
      )
      if (previous) cablePoints.push(previous.x, previous.y, previous.z, point.x, point.y, point.z)
      previous = point
      if (step > 0 && step <= bulbsPerSpan) bulbPositions.push(point.clone().setY(point.y - 0.16))
    }
  }
  const cableGeometry = new THREE.BufferGeometry()
  cableGeometry.setAttribute('position', new THREE.Float32BufferAttribute(cablePoints, 3))
  root.add(new THREE.LineSegments(cableGeometry, new THREE.LineBasicMaterial({ color: 0x4a4239 })))

  const bulbs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.17, 6, 5),
    new THREE.MeshStandardMaterial({
      color: 0xffe6ac,
      emissive: 0xc27f1c,
      emissiveIntensity: 1,
      roughness: 0.4,
    }),
    bulbPositions.length,
  )
  bulbs.userData.isLampBulb = true
  const matrix = new THREE.Matrix4()
  const identity = new THREE.Quaternion()
  const unitScale = new THREE.Vector3(1, 1, 1)
  bulbPositions.forEach((position, index) => {
    matrix.compose(position, identity, unitScale)
    bulbs.setMatrixAt(index, matrix)
  })
  bulbs.instanceMatrix.needsUpdate = true
  root.add(bulbs)
  return root
}

function createLouvre(groundY: number, definition: Readonly<WorldDefinition>): THREE.Group {
  const root = placeLandmark(new THREE.Group(), definition, 'louvre-palace')
  root.name = '卢浮宫左侧文化景观翼'
  const limestone = LIMESTONE
  const roof = ZINC
  const gold = GOLD
  const wings = [
    { size: [31, 5.8, 6] as const, position: [0, groundY + 2.9, -6] as const },
    { size: [6, 5.8, 18] as const, position: [-15.5, groundY + 2.9, 0] as const },
    { size: [6, 5.8, 18] as const, position: [15.5, groundY + 2.9, 0] as const },
  ]
  for (const wing of wings) {
    root.add(box(wing.size, limestone, wing.position))
    const roofMesh = mansardRoof(wing.size[0] + 0.8, wing.size[2] + 0.8, 2.1, roof)
    roofMesh.position.set(wing.position[0], groundY + 6.85, wing.position[2])
    // Gilded cornice under every eave: the palace was reading as one grey mass
    // from the game camera, and this line separates roof from facade.
    const cornice = box(
      [wing.size[0] + 1.1, 0.28, wing.size[2] + 1.1],
      gold,
      [wing.position[0], groundY + 5.72, wing.position[2]],
      0.45,
    )
    root.add(roofMesh, cornice)
  }
  for (const x of [-15.5, 0, 15.5]) {
    root.add(box([7.3, 7.1, 7.1], limestone, [x, groundY + 3.55, -6]))
    const pavilionRoof = new THREE.Mesh(
      new THREE.ConeGeometry(5.3, 3.25, 4),
      new THREE.MeshStandardMaterial({ color: roof, roughness: 0.7 }),
    )
    pavilionRoof.position.set(x, groundY + 8.7, -6)
    pavilionRoof.rotation.y = Math.PI / 4
    pavilionRoof.castShadow = true
    root.add(pavilionRoof)
    const finial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.22, 1.3, 6),
      new THREE.MeshStandardMaterial({ color: gold, metalness: 0.55 }),
    )
    finial.position.set(x, groundY + 10.8, -6)
    root.add(finial)
  }

  // Tall arched windows with gilded surrounds; the glass is a warm sky tint so
  // the facade sparkles instead of being punched with dark holes.
  const windowMaterial = new THREE.MeshStandardMaterial({
    color: 0x9fc9dd,
    roughness: 0.18,
    metalness: 0.2,
    emissive: 0x2c4453,
    emissiveIntensity: 0.35,
  })
  const windowFrameMaterial = new THREE.MeshStandardMaterial({
    color: gold,
    roughness: 0.5,
    metalness: 0.45,
  })
  const windowPositions: Array<[number, number]> = []
  for (const z of [-2.9, -9.1]) {
    for (let x = -12; x <= 12; x += 3) windowPositions.push([x, z])
  }
  const windowFrames = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.94, 1.68, 0.1),
    windowFrameMaterial,
    windowPositions.length,
  )
  const windowPanes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.72, 1.45, 0.14),
    windowMaterial,
    windowPositions.length,
  )
  const windowMatrix = new THREE.Matrix4()
  const identity = new THREE.Quaternion()
  const unitScale = new THREE.Vector3(1, 1, 1)
  windowPositions.forEach(([x, z], index) => {
    windowMatrix.compose(new THREE.Vector3(x, groundY + 3.15, z), identity, unitScale)
    windowFrames.setMatrixAt(index, windowMatrix)
    windowPanes.setMatrixAt(index, windowMatrix)
  })
  windowFrames.instanceMatrix.needsUpdate = true
  windowPanes.instanceMatrix.needsUpdate = true
  root.add(windowFrames, windowPanes)

  const pilasters = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.4, 2.7, 0.5),
    new THREE.MeshStandardMaterial({ color: limestone, roughness: 0.82 }),
    7,
  )
  pilasters.castShadow = true
  for (let index = 0; index < 7; index += 1) {
    windowMatrix.compose(
      new THREE.Vector3(-9 + index * 3, groundY + 1.35, -2.65),
      identity,
      unitScale,
    )
    pilasters.setMatrixAt(index, windowMatrix)
  }
  pilasters.instanceMatrix.needsUpdate = true
  root.add(pilasters)

  // The gallery wings used to stop at a clean limestone slab once the central
  // pavilion left frame. A second, lower row of bays gives the courtyard a
  // readable architectural rhythm without turning the landmark into dozens of
  // individual meshes. These stay deliberately shallow: they are facade relief
  // rather than rooms that could compete with player-built facilities.
  const galleryBayPositions: Array<[number, number, number]> = []
  for (const x of [-15.5, 15.5]) {
    for (let z = -1.5; z <= 7.5; z += 3) galleryBayPositions.push([x, z, x < 0 ? -1 : 1])
  }
  for (let x = -12; x <= 12; x += 3) galleryBayPositions.push([x, -9.12, 0])
  const galleryFrames = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.86, 1.5, 0.12),
    windowFrameMaterial,
    galleryBayPositions.length,
  )
  galleryFrames.name = 'Louvre gallery window surrounds'
  const galleryPanes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.62, 1.26, 0.14),
    windowMaterial,
    galleryBayPositions.length,
  )
  galleryPanes.name = 'Louvre gallery window panes'
  galleryBayPositions.forEach(([x, z, side], index) => {
    const rotation = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      side === 0 ? 0 : Math.PI / 2,
    )
    const offset = side === 0 ? 0 : side * 3.12
    windowMatrix.compose(new THREE.Vector3(x + offset, groundY + 3.1, z), rotation, unitScale)
    galleryFrames.setMatrixAt(index, windowMatrix)
    galleryPanes.setMatrixAt(index, windowMatrix)
  })
  galleryFrames.castShadow = true
  galleryPanes.castShadow = true
  galleryFrames.instanceMatrix.needsUpdate = true
  galleryPanes.instanceMatrix.needsUpdate = true

  // Sparse dormers and chimneys break the long zinc silhouette into a layered
  // Paris roofline. Both are instanced and opaque so the distant landmark stays
  // within the static-background budget.
  const roofDetails: Array<[number, number, number]> = []
  for (const x of [-11.5, -7.5, -3.5, 3.5, 7.5, 11.5]) roofDetails.push([x, -6, 0])
  for (const z of [-3, 1, 5]) roofDetails.push([-15.5, z, Math.PI / 2], [15.5, z, Math.PI / 2])
  const dormerFaces = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.05, 0.92, 0.2),
    new THREE.MeshStandardMaterial({ color: LIMESTONE_SHADE, roughness: 0.82 }),
    roofDetails.length,
  )
  dormerFaces.name = 'Louvre zinc roof dormers'
  const dormerCaps = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.84, 0.9, 4),
    new THREE.MeshStandardMaterial({ color: roof, roughness: 0.7, metalness: 0.14 }),
    roofDetails.length,
  )
  dormerCaps.name = 'Louvre dormer roof caps'
  roofDetails.forEach(([x, z, rotationY], index) => {
    const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotationY)
    windowMatrix.compose(new THREE.Vector3(x, groundY + 8.08, z), rotation, unitScale)
    dormerFaces.setMatrixAt(index, windowMatrix)
    windowMatrix.compose(new THREE.Vector3(x, groundY + 8.95, z), rotation, unitScale)
    dormerCaps.setMatrixAt(index, windowMatrix)
  })
  const chimneys = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.62, 1.35, 0.62),
    new THREE.MeshStandardMaterial({ color: LIMESTONE_SHADE, roughness: 0.9 }),
    6,
  )
  chimneys.name = 'Louvre roof chimneys'
  ;[
    [-13.5, -9],
    [-6.5, -9],
    [6.5, -9],
    [13.5, -9],
    [-15.5, 6.5],
    [15.5, 6.5],
  ].forEach(([x, z], index) => {
    windowMatrix.compose(new THREE.Vector3(x, groundY + 8.9, z), identity, unitScale)
    chimneys.setMatrixAt(index, windowMatrix)
  })
  for (const detail of [dormerFaces, dormerCaps, chimneys]) {
    detail.castShadow = true
    detail.instanceMatrix.needsUpdate = true
  }
  root.add(galleryFrames, galleryPanes, dormerFaces, dormerCaps, chimneys)

  // Tricolour hung from the central pavilion, as the palace does on fête days.
  const drape = createTricolorBanner([3.9, 3.4, 0.18])
  drape.position.set(0, groundY + 4.4, -2.3)
  root.add(drape)
  return root
}

function createGlassPyramid(groundY: number, definition: Readonly<WorldDefinition>): THREE.Group {
  // 根组原先与卢浮宫共点 (-50, 0, 1)，金字塔真身靠组内 z:7.3 偏出去——组根旋转了
  // π/2，局部 +z 即世界 +x，所以它实际出现在 x=-42.7。现在把根摆到真身所在处、
  // 组内偏移归零：世界坐标逐点抵消，视觉零变化，而 `worldPosition` 终于指向金字塔
  // 自己而不是隔壁的宫殿（锚点解析用的就是这个坐标）。
  const root = placeLandmark(new THREE.Group(), definition, 'louvre-glass-pyramid')
  root.name = '卢浮宫玻璃金字塔'
  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x9fd4df,
    transparent: true,
    opacity: 0.58,
    roughness: 0.08,
    metalness: 0.05,
    side: THREE.DoubleSide,
  })
  const pyramid = new THREE.Mesh(new THREE.ConeGeometry(5.2, 6.3, 4), glassMaterial)
  pyramid.position.set(0, groundY + 3.18, 0)
  pyramid.rotation.y = Math.PI / 4
  pyramid.castShadow = true
  root.add(pyramid)
  const frame = new THREE.LineSegments(
    new THREE.EdgesGeometry(pyramid.geometry),
    new THREE.LineBasicMaterial({ color: 0xe5f5f6 }),
  )
  frame.position.copy(pyramid.position)
  frame.rotation.copy(pyramid.rotation)
  root.add(frame)
  root.add(box([12, 0.2, 12], 0xd7cab1, [0, groundY + 0.1, 0]))
  for (const offsetX of [-8, 8]) {
    const small = new THREE.Mesh(new THREE.ConeGeometry(1.55, 1.9, 4), glassMaterial)
    small.position.set(offsetX, groundY + 1.05, 0)
    small.rotation.y = Math.PI / 4
    root.add(small)
  }
  return root
}

function createEiffelTower(definition: Readonly<WorldDefinition>): THREE.Group {
  const root = placeLandmark(new THREE.Group(), definition, 'eiffel-tower-silhouette')
  root.name = '埃菲尔铁塔'
  // The real tower is painted "brun Eiffel", a warm bronze that lifts to gold
  // under sunlight — the previous near-black iron was the single biggest source
  // of the scene reading as gloomy, so the lattice is keyed warm and the
  // decorative bracing glows gold to sell the evening illumination.
  const iron = new THREE.MeshStandardMaterial({
    color: 0x9a7a4f,
    roughness: 0.52,
    metalness: 0.34,
    emissive: 0x3a2607,
    emissiveIntensity: 0.32,
  })
  const warmIron = new THREE.MeshStandardMaterial({
    color: 0xc9a05a,
    emissive: 0x8a5a12,
    emissiveIntensity: 0.62,
    roughness: 0.44,
    metalness: 0.3,
  })

  const signs = [-1, 1] as const
  for (const xSign of signs) {
    for (const zSign of signs) {
      const base = new THREE.Vector3(xSign * 6, 0.4, zSign * 6)
      const first = new THREE.Vector3(xSign * 3.5, 9, zSign * 3.5)
      const second = new THREE.Vector3(xSign * 1.65, 19.5, zSign * 1.65)
      const crown = new THREE.Vector3(xSign * 0.72, 28, zSign * 0.72)
      root.add(
        beamBetween(base, first, 0.48, iron),
        beamBetween(first, second, 0.36, iron),
        beamBetween(second, crown, 0.25, iron),
      )
    }
  }

  for (const [height, width, thickness] of [
    [7.4, 10.4, 0.72],
    [17.1, 5.5, 0.58],
    [27.2, 2.65, 0.46],
  ] as const) {
    root.add(box([width, thickness, width], 0xb08a54, [0, height, 0], 0.5))
  }

  for (const z of [-4.5, 4.5]) {
    root.add(
      beamBetween(new THREE.Vector3(-5.1, 2, z), new THREE.Vector3(5.1, 7.2, z), 0.12, warmIron),
      beamBetween(new THREE.Vector3(5.1, 2, z), new THREE.Vector3(-5.1, 7.2, z), 0.12, warmIron),
    )
  }
  for (const x of [-4.5, 4.5]) {
    root.add(
      beamBetween(new THREE.Vector3(x, 2, -5.1), new THREE.Vector3(x, 7.2, 5.1), 0.12, warmIron),
      beamBetween(new THREE.Vector3(x, 2, 5.1), new THREE.Vector3(x, 7.2, -5.1), 0.12, warmIron),
    )
  }

  const lowerArchMaterial = new THREE.MeshStandardMaterial({
    color: 0xa8834e,
    roughness: 0.55,
    metalness: 0.25,
  })
  for (const rotationY of [0, Math.PI / 2]) {
    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(4.1, 0.24, 7, 22, Math.PI),
      lowerArchMaterial,
    )
    arch.position.y = 3.1
    arch.rotation.set(0, rotationY, 0)
    root.add(arch)
  }
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.78, 7.5, 4), iron)
  upper.position.y = 31
  upper.rotation.y = Math.PI / 4
  root.add(upper)
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.18, 5.5, 6), warmIron)
  spire.position.y = 37.3
  root.add(spire)

  // Tricolour beacon stack on the mast, mirroring the tower's national-day
  // floodlighting: three emissive rings that stay legible even top-down.
  ;[BLEU, BLANC, ROUGE].forEach((color, index) => {
    const beacon = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.16, 6, 14),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.75,
        roughness: 0.5,
      }),
    )
    beacon.rotation.x = Math.PI / 2
    beacon.position.y = 33.2 + index * 0.85
    beacon.userData.isLampBulb = true
    root.add(beacon)
  })
  return root
}

function createArcDeTriomphe(definition: Readonly<WorldDefinition>): THREE.Group {
  const root = placeLandmark(new THREE.Group(), definition, 'arc-de-triomphe')
  root.name = '凯旋门与通车拱道'
  const stone = LIMESTONE
  const shadowStone = LIMESTONE_SHADE
  root.add(
    box([5.2, 12, 4], stone, [-5.5, 6, 0]),
    box([5.2, 12, 4], stone, [5.5, 6, 0]),
    box([16.2, 4.6, 4], stone, [0, 12.5, 0]),
    box([17.2, 0.7, 4.8], shadowStone, [0, 15.05, 0]),
    box([17.8, 0.55, 5.1], stone, [0, 15.7, 0]),
  )
  const archMaterial = new THREE.MeshStandardMaterial({ color: shadowStone, roughness: 0.82 })
  for (const z of [-2.05, 2.05]) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(3.05, 0.48, 8, 22, Math.PI), archMaterial)
    arch.position.set(0, 8.2, z)
    root.add(arch)
  }
  const reliefMaterial = new THREE.MeshStandardMaterial({ color: 0xe4d3ae, roughness: 0.9 })
  for (const x of [-5.5, 5.5]) {
    for (const z of [-2.08, 2.08]) {
      const relief = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.1, 0.2), reliefMaterial)
      relief.position.set(x, 7.3, z)
      root.add(relief)
    }
  }
  root.add(box([11.8, 0.28, 7.2], 0xd6c4a2, [0, 0.24, 0]))

  // The giant tricolour hung inside the vault is the Arc's signature national
  // image; it also gives the monument a strong colour note from any camera angle.
  const drape = createTricolorBanner([5.4, 6.6, 0.16])
  drape.position.set(0, 8.4, 0)
  root.add(drape)
  // Gilded cornice band, so the crown catches light instead of going flat.
  root.add(box([17.4, 0.3, 4.4], GOLD, [0, 14.6, 0], 0.45))
  return root
}

/**
 * Seine crossing in the spirit of the Pont des Arts: pale stone deck, ironwork
 * parapets, a haze of brass "love locks" on the railings and a tricolour
 * pennant line strung the length of the span.
 */
function createBridge(x: number, groundY: number): THREE.Group {
  const bridge = new THREE.Group()
  bridge.position.x = x
  bridge.add(box([8.2, 0.75, 15], 0xe0d1b4, [0, groundY + 1.15, -38]))
  for (const side of [-4.25, 4.25])
    bridge.add(box([0.25, 1.15, 15], 0x50565a, [side, groundY + 2, -38]))

  const locks = new THREE.InstancedMesh(
    new THREE.TorusGeometry(0.13, 0.045, 5, 8),
    new THREE.MeshStandardMaterial({ color: 0xe3c274, metalness: 0.65, roughness: 0.38 }),
    48,
  )
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2)
  const unitScale = new THREE.Vector3(1, 1, 1)
  for (let index = 0; index < 48; index += 1) {
    const side = index % 2 === 0 ? -4.25 : 4.25
    const row = Math.floor(index / 2)
    matrix.compose(
      new THREE.Vector3(
        side,
        groundY + 1.85 + (row % 3) * 0.24,
        -44.6 + row * 0.56 + (index % 2) * 0.18,
      ),
      rotation,
      unitScale,
    )
    locks.setMatrixAt(index, matrix)
  }
  locks.instanceMatrix.needsUpdate = true
  bridge.add(locks)

  // Tricolour banner faced onto the outside of both parapets; the stripes run
  // along the span because a box's ±X faces map their UV along Z.
  for (const side of [-4.44, 4.44]) {
    const banner = createTricolorBanner([0.18, 0.92, 14.6])
    banner.position.set(side, groundY + 2.05, -38)
    bridge.add(banner)
  }
  return bridge
}

interface TreeInstances {
  root: THREE.Group
  /** Shared foliage material for the crown InstancedMesh covering the entire street-tree
   * field (~40+ tree positions via per-instance transforms) — a genuine season-tintable
   * material, unlike the brown trunk material which should stay untinted. */
  crownMaterial: THREE.MeshStandardMaterial
}

function createTreeInstances(groundY: number): TreeInstances {
  const root = register(new THREE.Group(), 'paris-street-trees')
  // Tagged isSwayGroup: WindSwayController now leans each InstancedMesh instance
  // about its own ground point (see its per-instance pivot handling), instead of
  // rotating the whole batch as one rigid body — the whole-field sweep this
  // comment used to warn about is fixed at the controller level.
  // 2026-09-05：整体疏化到原先的一半左右（113 → 60）。原本每条林带的间距都密到
  // 相邻树冠彼此咬合，从游戏镜头看是一圈连续的绿墙而不是一排树，把中间的开阔草坪也
  // 挤小了。**加大的是间距，不是删掉某条林带**——每条带子的构图角色（背景双排、两侧
  // 纵列、开阔地的花树轴线）都保留，只是让树与树之间透出地面。
  //
  // ⚠ 树是 `InstancedMesh`，疏化不会减少 draw call，只减三角面。这轮改动的目的是
  // 构图，不是管线开销。
  const positions: Array<[number, number]> = []
  for (let x = -68; x <= 68; x += 12) positions.push([x, -28], [x, -48])
  for (let z = -20; z <= 48; z += 13) positions.push([-65, z], [47, z])
  for (const z of [-19, -3, 13]) positions.push([-57, z], [-63, z])
  for (const z of [-5, 15, 47]) positions.push([46, z], [70, z])
  // Blossom alleys framing the park's open middle, so the green belt reads as
  // a designed avenue rather than a hedge at the map border.
  for (let x = -62; x <= 62; x += 14) positions.push([x, -24.2])
  for (let x = -40; x <= 34; x += 16) positions.push([x, 52])
  const trunk = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.22, 0.34, 3.3, 7),
    new THREE.MeshStandardMaterial({ color: 0x6f4d39, roughness: 1 }),
    positions.length,
  )
  // Base colour is left white so per-instance colours are the only tint; the
  // material is still the single season-tintable foliage handle for the field.
  const crownMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 })
  const crown = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1.55, 1),
    crownMaterial,
    positions.length,
  )
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion()
  // Chestnut / lime / plane-tree greens lifted well above the old muted set,
  // with two blossom tones woven in every seventh tree for the spring-in-Paris
  // read the scene was missing.
  const crownColors = [0x6da35a, 0x84bb63, 0x5c9351, 0x93c96e, 0x74ab5c]
  const blossomColors = [BLOSSOM_PINK, BLOSSOM_CREAM]
  positions.forEach(([x, z], index) => {
    const isFormalLouvreRow = x >= -58 && x <= -32 && z >= -22 && z <= 24
    const jitterAmount = isFormalLouvreRow ? 0.16 : 0.72
    const jitterX = ((((index * 37) % 13) - 6) / 6) * jitterAmount
    const jitterZ = ((((index * 53) % 11) - 5) / 5) * jitterAmount
    const positionX = x + jitterX
    const positionZ = z + jitterZ
    const treeRotation = ((index * 29) % 17) * 0.13
    rotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), treeRotation)
    matrix.compose(
      new THREE.Vector3(positionX, groundY + 1.65, positionZ),
      rotation,
      new THREE.Vector3(0.92 + (index % 3) * 0.05, 0.9 + (index % 2) * 0.08, 0.92),
    )
    trunk.setMatrixAt(index, matrix)
    matrix.compose(
      new THREE.Vector3(positionX, groundY + 4.15 + (index % 3) * 0.12, positionZ),
      rotation,
      new THREE.Vector3(index % 2 ? 0.78 : 0.94, 1.18 + (index % 4) * 0.1, index % 3 ? 0.84 : 1),
    )
    crown.setMatrixAt(index, matrix)
    const isBlossom = index % 7 === 3
    crown.setColorAt(
      index,
      new THREE.Color(
        isBlossom
          ? blossomColors[Math.floor(index / 7) % 2]!
          : crownColors[index % crownColors.length]!,
      ),
    )
  })
  trunk.instanceMatrix.needsUpdate = true
  crown.instanceMatrix.needsUpdate = true
  if (crown.instanceColor) crown.instanceColor.needsUpdate = true
  trunk.castShadow = true
  crown.castShadow = true
  root.add(trunk, crown)
  root.userData.isSwayGroup = true
  return { root, crownMaterial }
}

/**
 * Tuileries-style *parterre de broderie*: a gravel panel, a clipped box hedge
 * outline, four topiary cones at the corners and a tricolour flower infill.
 *
 * All beds across every parterre share three instanced meshes (one per
 * tricolour band) and the cones share one more, so the formal gardens stay
 * cheap while carrying most of the scene's colour.
 */
function createParterreField(
  panels: readonly (readonly [x: number, z: number, width: number, depth: number])[],
  groundY: number,
): THREE.Group {
  const root = new THREE.Group()
  const gravel = new THREE.MeshStandardMaterial({ color: 0xdfd3b6, roughness: 0.98 })
  const hedge = new THREE.MeshStandardMaterial({ color: 0x3f7a44, roughness: 0.95 })

  const bedTransforms: THREE.Matrix4[][] = [[], [], []]
  const coneTransforms: THREE.Matrix4[] = []
  const panelTransforms: THREE.Matrix4[] = []
  const railTransforms: THREE.Matrix4[] = []
  const identity = new THREE.Quaternion()
  const unitScale = new THREE.Vector3(1, 1, 1)

  for (const [x, z, width, depth] of panels) {
    panelTransforms.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, groundY + 0.07, z),
        identity,
        new THREE.Vector3(width, 1, depth),
      ),
    )

    // Hedge outline drawn as four low rails rather than a solid ring.
    for (const [ox, oz, sx, sz] of [
      [0, -depth / 2 + 0.35, width, 0.5],
      [0, depth / 2 - 0.35, width, 0.5],
      [-width / 2 + 0.35, 0, 0.5, depth],
      [width / 2 - 0.35, 0, 0.5, depth],
    ] as const) {
      railTransforms.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(x + ox, groundY + 0.4, z + oz),
          identity,
          new THREE.Vector3(sx, 1, sz),
        ),
      )
    }

    // Three tricolour bands running the length of the panel.
    const bandDepth = (depth - 1.8) / 3
    for (let band = 0; band < 3; band += 1) {
      bedTransforms[band]!.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(x, groundY + 0.28, z + (band - 1) * bandDepth),
          identity,
          new THREE.Vector3(width - 1.6, 1, bandDepth * 0.82),
        ),
      )
    }
    for (const cx of [-width / 2 + 0.35, width / 2 - 0.35]) {
      for (const cz of [-depth / 2 + 0.35, depth / 2 - 0.35]) {
        coneTransforms.push(
          new THREE.Matrix4().compose(
            new THREE.Vector3(x + cx, groundY + 1.05, z + cz),
            identity,
            unitScale,
          ),
        )
      }
    }
  }

  const gravelPanels = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 0.14, 1),
    gravel,
    panelTransforms.length,
  )
  panelTransforms.forEach((matrix, index) => gravelPanels.setMatrixAt(index, matrix))
  gravelPanels.instanceMatrix.needsUpdate = true
  gravelPanels.receiveShadow = true

  const rails = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 0.55, 1),
    hedge,
    railTransforms.length,
  )
  railTransforms.forEach((matrix, index) => rails.setMatrixAt(index, matrix))
  rails.instanceMatrix.needsUpdate = true
  rails.castShadow = true
  root.add(gravelPanels, rails)

  ;[BLEU, BLANC, ROUGE].forEach((color, band) => {
    const transforms = bedTransforms[band]!
    const bed = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 0.3, 1),
      new THREE.MeshStandardMaterial({ color, roughness: 0.92 }),
      transforms.length,
    )
    transforms.forEach((matrix, index) => bed.setMatrixAt(index, matrix))
    bed.instanceMatrix.needsUpdate = true
    bed.receiveShadow = true
    root.add(bed)
  })

  const cones = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.62, 2.1, 7),
    new THREE.MeshStandardMaterial({ color: 0x38713d, roughness: 0.95 }),
    coneTransforms.length,
  )
  coneTransforms.forEach((matrix, index) => cones.setMatrixAt(index, matrix))
  cones.instanceMatrix.needsUpdate = true
  cones.castShadow = true
  root.add(cones)
  return root
}

/** Circular basin with a jet plume — the focal point of each formal garden. */
function createFountainBasin(x: number, z: number, groundY: number, radius: number): THREE.Group {
  const fountain = new THREE.Group()
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, 0.62, 20),
    new THREE.MeshStandardMaterial({ color: 0xeee2c9, roughness: 0.8 }),
  )
  rim.position.set(x, groundY + 0.31, z)
  rim.castShadow = true
  rim.receiveShadow = true
  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(radius - 0.35, radius - 0.35, 0.66, 20),
    new THREE.MeshPhysicalMaterial({
      color: 0x63bfe0,
      roughness: 0.12,
      metalness: 0.05,
      transparent: true,
      opacity: 0.88,
    }),
  )
  water.position.set(x, groundY + 0.38, z)
  const jet = new THREE.Mesh(
    new THREE.ConeGeometry(0.34, 2.6, 8),
    new THREE.MeshPhysicalMaterial({
      color: 0xd8f2fb,
      roughness: 0.05,
      transparent: true,
      opacity: 0.62,
    }),
  )
  jet.position.set(x, groundY + 1.85, z)
  fountain.add(rim, water, jet)
  return fountain
}

/** Instanced run of stone flower troughs, used to edge plazas and terraces. */
function createFlowerBorder(
  positions: readonly (readonly [x: number, z: number])[],
  groundY: number,
  yaw: number,
): THREE.Group {
  const root = new THREE.Group()
  const troughs = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.9, 0.46, 0.9),
    new THREE.MeshStandardMaterial({ color: 0xe7dcc2, roughness: 0.9 }),
    positions.length,
  )
  const blooms = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.65, 0.34, 0.68),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }),
    positions.length,
  )
  // Deliberately *not* tricolour: the flag/parterre accents own bleu-blanc-rouge,
  // so the borders stay in soft garden pastels and the hierarchy holds.
  const bloomColors = [0xe58aa5, 0xf3e2be, 0xac91c9, 0xef9a6f, 0xf6f1e6]
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
  const unitScale = new THREE.Vector3(1, 1, 1)
  positions.forEach(([x, z], index) => {
    matrix.compose(new THREE.Vector3(x, groundY + 0.31, z), rotation, unitScale)
    troughs.setMatrixAt(index, matrix)
    matrix.compose(new THREE.Vector3(x, groundY + 0.66, z), rotation, unitScale)
    blooms.setMatrixAt(index, matrix)
    blooms.setColorAt(index, new THREE.Color(bloomColors[index % bloomColors.length]!))
  })
  for (const mesh of [troughs, blooms]) {
    mesh.castShadow = true
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }
  root.add(troughs, blooms)
  return root
}

function createLandmarkGardens(groundY: number): THREE.Group {
  const root = register(new THREE.Group(), 'paris-landmark-gardens')
  const green = new THREE.MeshStandardMaterial({ color: 0x4f9151, roughness: 0.95 })
  for (const [x, z] of [
    [-63, -15],
    [-63, 15],
    [-57, -15],
    [-57, 15],
    [45, -7],
    [70, -7],
    [45, 39],
    [60, 39],
  ] as const) {
    const shrub = new THREE.Mesh(new THREE.SphereGeometry(1.05, 8, 6), green)
    shrub.scale.y = 0.85
    shrub.position.set(x, groundY + 0.9, z)
    shrub.castShadow = true
    root.add(shrub)
  }

  // Two narrow parterres thread the Louvre courtyard between the palace wings
  // and the pyramid apron; the wider pair fills the Champ-de-Mars apron west of
  // the Eiffel Tower. Every panel sits inside its landmark's protected cells so
  // the formal gardens never squat on ground the player can build on.
  root.add(
    createParterreField(
      [
        [-50.7, -8, 3, 5],
        [-50.7, 10, 3, 5],
        [51.5, -15, 8.4, 5],
      ],
      groundY,
    ),
    createFountainBasin(51.5, -8, groundY, 2.4),
    createFountainBasin(-50.5, 1, groundY, 1.6),
  )

  // Flower troughs edge the Louvre forecourt and the Champ-de-Mars apron, which
  // is where the courtyard gravel used to read as empty pale ground.
  const louvreBorder: Array<[number, number]> = []
  for (let z = -19; z <= 21; z += 4) louvreBorder.push([-38.8, z])
  const eiffelBorder: Array<[number, number]> = []
  for (let z = -17.5; z <= -4.5; z += 3.2) eiffelBorder.push([46.9, z])
  root.add(
    createFlowerBorder(louvreBorder, groundY, Math.PI / 2),
    createFlowerBorder(eiffelBorder, groundY, Math.PI / 2),
  )
  return root
}

/**
 * Haussmann skyline backdrop.
 *
 * Three instanced layers carry the whole street wall: cream limestone blocks,
 * blue-grey zinc mansards, and the ground-floor café awnings that supply the
 * scene's chatter of saturated colour. A rooftop tricolour is planted on every
 * fifth building so the national accent carries all the way to the horizon.
 */
/**
 * City blocks laid out around the whole park, not just along the north bank.
 *
 * Each entry is a street run; `yaw` turns the block (and therefore its awnings
 * and balconies) to face the park, so the surrounding city always presents its
 * frontage inward. Everything stays outside the 72x54 map footprint and outside
 * the camera's 68-unit pan boundary, so it never competes with the playfield.
 */
function createSkylineBlockPositions(): Array<[x: number, z: number, yaw: number]> {
  const blocks: Array<[number, number, number]> = []
  for (let index = 0; index < 30; index += 1) {
    blocks.push([-82 + index * 5.6, -61 - (index % 2) * 3, 0])
  }
  for (let index = 0; index < 30; index += 1) {
    blocks.push([-118 + index * 7.6, -78 - (index % 2) * 4, 0])
  }
  for (let index = 0; index < 22; index += 1) {
    const z = -50 + index * 6.4
    blocks.push([-86 - (index % 2) * 3.5, z, Math.PI / 2])
    blocks.push([86 + (index % 2) * 3.5, z, -Math.PI / 2])
  }
  for (let index = 0; index < 28; index += 1) {
    blocks.push([-98 + index * 7, 74 + (index % 2) * 4, Math.PI])
  }
  return blocks
}

function createSkyline(groundY: number): AnimatedScenery {
  const root = register(new THREE.Group(), 'paris-city-skyline')
  const blocks = createSkylineBlockPositions()
  const count = blocks.length
  // Warm limestone range, several stops brighter than the old grey-beige mix.
  const facadeColors = [0xf0e4c8, 0xe7d9ba, 0xf6ecd6, 0xdfd0af]
  const awningColors = [ROUGE, 0x2f6d55, BLEU, 0xd8863c, 0x7c4a63]
  const buildings = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }),
    count,
  )
  const roofs = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.72, 1.8, 4),
    new THREE.MeshStandardMaterial({ color: ZINC, roughness: 0.72, metalness: 0.16 }),
    count,
  )
  const awnings = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 0.42, 1.5),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }),
    count,
  )
  const balconies = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 0.16, 0.55),
    new THREE.MeshStandardMaterial({ color: 0x4b5157, roughness: 0.6, metalness: 0.4 }),
    count,
  )
  const matrix = new THREE.Matrix4()
  const blockRotation = new THREE.Quaternion()
  const roofRotation = new THREE.Quaternion()
  const axisY = new THREE.Vector3(0, 1, 0)
  const frontOffset = new THREE.Vector3()
  const flagPositions: Array<[number, number]> = []
  blocks.forEach(([x, z, yaw], index) => {
    const width = 4 + (index % 4) * 1.2
    const height = 4.5 + (index % 5) * 1.15
    blockRotation.setFromAxisAngle(axisY, yaw)
    roofRotation.setFromAxisAngle(axisY, yaw + Math.PI / 4)
    matrix.compose(
      new THREE.Vector3(x, groundY + height / 2, z),
      blockRotation,
      new THREE.Vector3(width, height, 5.8),
    )
    buildings.setMatrixAt(index, matrix)
    buildings.setColorAt(index, new THREE.Color(facadeColors[index % facadeColors.length]!))
    matrix.compose(
      new THREE.Vector3(x, groundY + height + 0.9, z),
      roofRotation,
      new THREE.Vector3(width, 1, width),
    )
    roofs.setMatrixAt(index, matrix)
    // Awning and balcony hang off the block's local +Z face, which `yaw` has
    // already turned to point at the park.
    frontOffset.set(0, 0, 3.2).applyQuaternion(blockRotation)
    matrix.compose(
      new THREE.Vector3(x + frontOffset.x, groundY + 2.05, z + frontOffset.z),
      blockRotation,
      new THREE.Vector3(width * 0.72, 1, 1),
    )
    awnings.setMatrixAt(index, matrix)
    awnings.setColorAt(index, new THREE.Color(awningColors[index % awningColors.length]!))
    frontOffset.set(0, 0, 2.98).applyQuaternion(blockRotation)
    matrix.compose(
      new THREE.Vector3(x + frontOffset.x, groundY + height * 0.62, z + frontOffset.z),
      blockRotation,
      new THREE.Vector3(width * 0.86, 1, 1),
    )
    balconies.setMatrixAt(index, matrix)
    // Only the tallest variant (index % 5 === 4) gets a roof flag, which keeps
    // every mast planted on an identical ridge height.
    //
    // 2026-09-05：由 `% 5` 收到 `% 10`，屋顶旗 26 → 13。**`% 10 === 4` 是
    // `% 5 === 4` 的严格子集**（两者都要求 index mod 5 = 4），所以上面那条「所有旗杆
    // 同屋脊高度」的不变量原样成立——改成 `% 10 === 9` 之类同样成立，但换成
    // `% 8` 这种与 5 不整除的步长就会把旗插到矮楼上去。
    if (index % 10 === 4) flagPositions.push([x, z])
  })
  for (const mesh of [buildings, roofs, awnings, balconies]) {
    mesh.castShadow = true
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }
  buildings.receiveShadow = true
  root.add(buildings, roofs, awnings, balconies)

  // Wooded squares filling the gaps between the outer streets, so the ground
  // beyond the park is a city with parks in it rather than an endless lawn.
  const groveCount = 90
  const groves = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshStandardMaterial({ color: 0x5d9152, roughness: 0.96 }),
    groveCount,
  )
  for (let index = 0; index < groveCount; index += 1) {
    // Deterministic scatter across the four outer bands, skipping the map area.
    const band = index % 4
    const along = ((index * 37) % 100) / 100
    const depth = ((index * 53) % 100) / 100
    const x =
      band === 0 || band === 3
        ? -120 + along * 240
        : band === 1
          ? -78 - depth * 34
          : 78 + depth * 34
    const z = band === 0 ? -58 - depth * 34 : band === 3 ? 62 + depth * 32 : -56 + along * 128
    const scale = 2.6 + ((index * 29) % 7) * 0.55
    matrix.compose(
      new THREE.Vector3(x, groundY + scale * 0.55, z),
      new THREE.Quaternion(),
      new THREE.Vector3(scale, scale * 0.72, scale),
    )
    groves.setMatrixAt(index, matrix)
  }
  groves.instanceMatrix.needsUpdate = true
  groves.castShadow = true
  root.add(groves)

  const rooftopFlags = createTricolorFlagField(flagPositions, groundY + 10.9, {
    poleHeight: 3.4,
    clothLength: 1.9,
  })
  root.add(rooftopFlags.root)
  return { root, update: rooftopFlags.update }
}

/**
 * Seine promenade dressing: striped café parasols with their tables, the dark
 * green `bouquiniste` book boxes of the quays, and geranium planters.
 *
 * Everything repeats through instanced meshes keyed to a shared position list,
 * so a full riverside of terraces costs six objects.
 */
function createRiversideTerraces(groundY: number): THREE.Group {
  const root = register(new THREE.Group(), 'paris-riverside-terraces')
  const parasols: Array<[number, number]> = []
  const stalls: Array<[number, number, number]> = []
  const planters: Array<[number, number]> = []
  for (let x = -62; x <= 62; x += 11) {
    // South quay faces the river, north quay backs onto the boulevard.
    parasols.push([x, -25.4], [x + 5.5, -50.6])
    stalls.push([x + 2.6, -27.4, 0], [x - 2.6, -48.6, Math.PI])
    planters.push([x - 4.4, -25.4], [x + 1.1, -50.6])
  }

  const canopyColors = [ROUGE, BLANC, BLEU, 0x2f6d55]
  const canopies = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1.75, 0.85, 8),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }),
    parasols.length,
  )
  const masts = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.07, 0.07, 2.6, 5),
    new THREE.MeshStandardMaterial({ color: 0x8d7754, roughness: 0.8 }),
    parasols.length,
  )
  const tables = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.62, 0.5, 0.12, 10),
    new THREE.MeshStandardMaterial({ color: 0xf1ead8, roughness: 0.6 }),
    parasols.length,
  )
  const matrix = new THREE.Matrix4()
  const identity = new THREE.Quaternion()
  const unitScale = new THREE.Vector3(1, 1, 1)
  parasols.forEach(([x, z], index) => {
    matrix.compose(new THREE.Vector3(x, groundY + 2.75, z), identity, unitScale)
    canopies.setMatrixAt(index, matrix)
    canopies.setColorAt(index, new THREE.Color(canopyColors[index % canopyColors.length]!))
    matrix.compose(new THREE.Vector3(x, groundY + 1.3, z), identity, unitScale)
    masts.setMatrixAt(index, matrix)
    matrix.compose(new THREE.Vector3(x, groundY + 0.78, z), identity, unitScale)
    tables.setMatrixAt(index, matrix)
  })

  const bookBoxes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2.3, 0.85, 0.9),
    new THREE.MeshStandardMaterial({ color: 0x2c5c46, roughness: 0.72 }),
    stalls.length,
  )
  const bookLids = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2.4, 0.14, 1.5),
    new THREE.MeshStandardMaterial({ color: 0x24493a, roughness: 0.66 }),
    stalls.length,
  )
  const rotation = new THREE.Quaternion()
  stalls.forEach(([x, z, yaw], index) => {
    rotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
    matrix.compose(new THREE.Vector3(x, groundY + 0.85, z), rotation, unitScale)
    bookBoxes.setMatrixAt(index, matrix)
    matrix.compose(new THREE.Vector3(x, groundY + 1.34, z + 0.3), rotation, unitScale)
    bookLids.setMatrixAt(index, matrix)
  })

  const geraniums = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.5, 0.62, 0.62),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }),
    planters.length,
  )
  const planterColors = [ROUGE, 0xf0a3b6, BLANC]
  planters.forEach(([x, z], index) => {
    matrix.compose(new THREE.Vector3(x, groundY + 0.4, z), identity, unitScale)
    geraniums.setMatrixAt(index, matrix)
    geraniums.setColorAt(index, new THREE.Color(planterColors[index % planterColors.length]!))
  })

  for (const mesh of [canopies, masts, tables, bookBoxes, bookLids, geraniums]) {
    mesh.castShadow = true
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }
  root.add(canopies, masts, tables, bookBoxes, bookLids, geraniums)
  return root
}

function createCar(color: number): THREE.Group {
  const car = new THREE.Group()
  car.add(box([2.3, 0.62, 1.18], color, [0, 0.52, 0]))
  car.add(box([1.15, 0.52, 1.02], 0xa9c3ca, [-0.15, 1.02, 0], 0.35))
  const wheelMaterial = sharedStandard({ color: 0x25282a, roughness: 0.9 })
  for (const x of [-0.72, 0.72]) {
    for (const z of [-0.62, 0.62]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 8), wheelMaterial)
      wheel.rotation.x = Math.PI / 2
      wheel.position.set(x, 0.28, z)
      car.add(wheel)
    }
  }
  return car
}

function createSeineBoat(index: number): THREE.Group {
  const boat = new THREE.Group()
  boat.name =
    index % 3 === 0 ? '塞纳河双层观光船' : index % 3 === 1 ? '塞纳河游览船' : '塞纳河通勤船'
  const lengths = [9.2, 7.4, 6.4, 8.6, 7, 9.8]
  const widths = [2.65, 2.25, 2, 2.5, 2.15, 2.8]
  const hullColors = [ROUGE, 0xf7f2e4, BLEU, 0xe8d6ad, 0x2f8067, 0xd8863c]
  const length = lengths[index % lengths.length]!
  const width = widths[index % widths.length]!
  const hullMaterial = new THREE.MeshStandardMaterial({
    color: hullColors[index % hullColors.length]!,
    roughness: 0.62,
  })
  const hull = new THREE.Mesh(new THREE.BoxGeometry(length, 0.72, width), hullMaterial)
  hull.position.y = 0.3
  hull.castShadow = true
  boat.add(hull)
  const bow = new THREE.Mesh(new THREE.ConeGeometry(width * 0.71, length * 0.24, 4), hullMaterial)
  bow.rotation.z = -Math.PI / 2
  bow.rotation.x = Math.PI / 4
  bow.position.set(length * 0.58, 0.3, 0)
  bow.castShadow = true
  boat.add(bow)

  const cabinLength = length * (index % 3 === 0 ? 0.58 : 0.46)
  boat.add(
    box([cabinLength, 0.95, width * 0.78], 0xeee7d7, [-length * 0.08, 1.08, 0], 0.72),
    box([cabinLength * 0.86, 0.42, width * 0.82], 0x79a9bc, [-length * 0.04, 1.18, 0], 0.3),
    box([length * 0.8, 0.14, width * 0.9], 0xd8c69f, [-length * 0.05, 1.62, 0]),
  )

  if (index % 3 === 0) {
    boat.add(
      box([length * 0.52, 0.18, width * 0.78], 0xc8b48e, [-length * 0.1, 2.28, 0]),
      box([0.12, 0.75, 0.12], 0x5f5a51, [-length * 0.32, 1.96, -width * 0.32]),
      box([0.12, 0.75, 0.12], 0x5f5a51, [length * 0.12, 1.96, -width * 0.32]),
      box([0.12, 0.75, 0.12], 0x5f5a51, [-length * 0.32, 1.96, width * 0.32]),
      box([0.12, 0.75, 0.12], 0x5f5a51, [length * 0.12, 1.96, width * 0.32]),
    )
  } else {
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.08, 1.7, 7),
      sharedStandard({ color: 0x4e514e, roughness: 0.7 }),
    )
    mast.position.set(-length * 0.24, 2.35, 0)
    boat.add(mast)
  }

  const lifebuoyMaterial = sharedStandard({ color: 0xe66c3d, roughness: 0.7 })
  for (const side of [-1, 1]) {
    const lifebuoy = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.07, 6, 12), lifebuoyMaterial)
    lifebuoy.position.set(length * 0.08, 1.05, side * (width * 0.52))
    lifebuoy.rotation.x = Math.PI / 2
    boat.add(lifebuoy)
  }
  // Stern tricolour — every bateau-mouche on the Seine flies one.
  const ensign = createTricolorBanner([1.1, 0.7, 0.06])
  ensign.rotation.y = Math.PI / 2
  ensign.position.set(-length * 0.52, 1.75, 0)
  boat.add(ensign)

  boat.userData.direction = index % 2 === 0 ? 1 : -1
  boat.rotation.y = boat.userData.direction < 0 ? Math.PI : 0
  return boat
}

export function createParisWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  // 必须在任何 `box()` 之前——见 `resetSharedBoxCaches` 上方关于 dispose 的说明。
  resetSharedBoxCaches()
  const root = new THREE.Group()
  root.name = 'Paris Theme World'
  const groundY = definition.environment.groundSurfaceY
  const mapWidth = definition.mapGrid.width * definition.mapGrid.cellSize
  const mapDepth = definition.mapGrid.height * definition.mapGrid.cellSize
  const groundCenterX = definition.mapGrid.originWorldX + mapWidth / 2
  const groundCenterZ = definition.mapGrid.originWorldZ + mapDepth / 2
  const waterSurfaceY = groundY + 0.1
  // Greater Paris continuing past the map edge, split upstream and downstream
  // of the Seine so the river runs on to both horizons instead of stopping at
  // the map boundary. Without this the park plate and the Haussmann skyline
  // behind it both hang in empty sky once the player pans out.
  const outskirts = new THREE.Group()
  outskirts.name = 'Greater Paris Surrounds'
  for (const [depth, centerZ] of [
    [260, 100],
    [204, -148],
  ] as const) {
    const slab = box([460, 0.9, depth], 0x7fae6a, [0, groundY - 0.47, centerZ], 0.98)
    slab.castShadow = false
    outskirts.add(slab)
  }

  const lawn = new THREE.Mesh(new THREE.BoxGeometry(mapWidth, 0.8, mapDepth), createLawnMaterial())
  lawn.position.set(groundCenterX, groundY - 0.4, groundCenterZ)
  lawn.receiveShadow = true
  lawn.name = 'Expanded Main Park Ground'

  const riverMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x46a8d8,
    roughness: 0.18,
    metalness: 0.06,
    transparent: true,
    opacity: 0.94,
    depthWrite: true,
  })
  // The Seine spans far wider than the map so it reads as a river flowing
  // through a city rather than a rectangle of water sitting inside the park.
  const riverbed = new THREE.Mesh(
    new THREE.BoxGeometry(460, 0.18, 12.8),
    new THREE.MeshStandardMaterial({ color: 0x2f7fa8, roughness: 0.72 }),
  )
  riverbed.name = 'Seine Blue Riverbed'
  riverbed.position.set(0, waterSurfaceY - 0.2, -38)
  const river = register(
    new THREE.Mesh(new THREE.BoxGeometry(460, 0.38, 13), riverMaterial),
    'seine-river',
  )
  river.position.set(0, waterSurfaceY, -38)
  river.receiveShadow = true

  const banks = register(new THREE.Group(), 'seine-riverbanks')
  banks.add(
    box([460, 1.5, 1.6], 0xdccbab, [0, groundY - 0.28, -30.7]),
    box([460, 1.5, 1.6], 0xdccbab, [0, groundY - 0.28, -45.3]),
    box([mapWidth + 3, 0.16, 3.3], 0xeadcc0, [0, groundY + 0.1, -28.4]),
    box([mapWidth + 3, 0.16, 3.3], 0xeadcc0, [0, groundY + 0.1, -47.6]),
  )

  const promenade = register(new THREE.Group(), 'paris-art-promenade')
  promenade.add(
    box([mapWidth - 3, 0.14, 2.7], 0xe6dbc3, [0, groundY + 0.08, -26.1]),
    box([mapWidth - 3, 0.14, 2.7], 0xe6dbc3, [0, groundY + 0.08, -49.9]),
  )

  const bridges = register(new THREE.Group(), 'paris-bridges')
  bridges.add(createBridge(-8, groundY), createBridge(27, groundY))

  const plaza = box([24, 0.16, 43], 0xe9dec5, [-50, groundY + 0.08, 1])
  plaza.name = 'Louvre Cultural Wing Courtyard'
  const louvre = createLouvre(groundY, definition)
  const pyramid = createGlassPyramid(groundY, definition)
  const eiffel = createEiffelTower(definition)
  const arc = createArcDeTriomphe(definition)
  const { root: trees, crownMaterial: treeCrownMaterial } = createTreeInstances(groundY)
  const gardens = createLandmarkGardens(groundY)
  const skyline = createSkyline(groundY)
  const terraces = createRiversideTerraces(groundY)

  const avenues = register(new THREE.Group(), 'paris-city-avenues')
  avenues.add(
    box([8, 0.12, 80], 0x5a6163, [52, groundY + 0.07, 18]),
    box([28, 0.12, 8], 0x5a6163, [52, groundY + 0.07, 26]),
    box([mapWidth + 2, 0.12, 7], 0x5a6163, [0, groundY + 0.07, -52]),
  )
  const roadMarkingMaterial = new THREE.MeshStandardMaterial({ color: 0xe9ddad, roughness: 0.9 })
  for (let z = -18; z <= 52; z += 5) {
    const marking = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 2.2), roadMarkingMaterial)
    marking.position.set(52, groundY + 0.15, z)
    avenues.add(marking)
  }

  const roundabout = new THREE.Mesh(
    new THREE.RingGeometry(10.5, 13.2, 40),
    new THREE.MeshStandardMaterial({
      color: 0x686d6c,
      roughness: 0.94,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  )
  roundabout.rotation.x = -Math.PI / 2
  roundabout.position.set(52, groundY + 0.2, 26)
  roundabout.renderOrder = 3
  avenues.add(roundabout)
  const island = new THREE.Mesh(
    new THREE.CircleGeometry(10.4, 40),
    new THREE.MeshStandardMaterial({
      color: 0x638d55,
      roughness: 0.95,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  )
  island.rotation.x = -Math.PI / 2
  island.position.set(52, groundY + 0.18, 26)
  island.renderOrder = 2
  avenues.add(island)

  const entrance = register(new THREE.Group(), 'paris-park-entrance')
  entrance.position.set(-1, groundY, 39)
  entrance.add(
    box([0.7, 4.2, 0.7], 0xe9d8b4, [-3.2, 2.1, 0]),
    box([0.7, 4.2, 0.7], 0xe9d8b4, [3.2, 2.1, 0]),
    box([7, 0.65, 0.8], GOLD, [0, 4.15, 0]),
    box([4.8, 1.2, 0.35], 0x8e2b40, [0, 4.25, 0]),
  )
  const entranceDrape = createTricolorBanner([4.2, 1.15, 0.2])
  entranceDrape.position.set(0, 3.05, 0)
  entrance.add(entranceDrape)

  const traffic = register(new THREE.Group(), 'paris-road-traffic')
  const avenueCars: THREE.Group[] = []
  const arcCars: THREE.Group[] = []
  const colors = [0x7a2336, 0x324f68, 0xe0b144, 0xe7e0d1, 0x436d52]
  for (let index = 0; index < 10; index += 1) {
    const car = createCar(colors[index % colors.length]!)
    car.position.set(-67 + index * 14, groundY, -52)
    traffic.add(car)
    avenueCars.push(car)
  }
  for (let index = 0; index < 5; index += 1) {
    const car = createCar(colors[(index + 2) % colors.length]!)
    car.rotation.y = Math.PI / 2
    car.position.set(52, groundY, -12 + index * 15)
    traffic.add(car)
    arcCars.push(car)
  }

  const boats = register(new THREE.Group(), 'seine-boats')
  const boatItems: THREE.Group[] = []
  for (let index = 0; index < 6; index += 1) {
    const boat = createSeineBoat(index)
    boat.position.set(-66 + index * 26, waterSurfaceY + 0.28, index % 2 ? -40.6 : -35.5)
    boats.add(boat)
    boatItems.push(boat)
  }

  // Champs-Élysées flag avenue: two facing rows down the boulevard, closed by a
  // ring of masts around the Étoile roundabout on the diagonals that the road
  // arms leave free.
  const westFlagPositions: Array<[number, number]> = []
  const eastFlagPositions: Array<[number, number]> = []
  // 2026-09-05：大道旗距 8 → 14，环凯旋门的斜向旗由 4 个角度减到 2 个。原先两侧各
  // 14 面旗把凯旋门整个围住，三色旗的高饱和红蓝在俯视镜头下比地标本身还抢眼——旗是
  // 用来给大道定向的，不该盖过它指向的东西。
  for (let z = -14; z <= 46; z += 14) {
    westFlagPositions.push([46.2, z])
    eastFlagPositions.push([57.8, z])
  }
  for (const degrees of [45, 135]) {
    const radians = THREE.MathUtils.degToRad(degrees)
    westFlagPositions.push([52 + Math.cos(radians) * 14.6, 26 + Math.sin(radians) * 14.6])
    eastFlagPositions.push([52 - Math.cos(radians) * 14.6, 26 - Math.sin(radians) * 14.6])
  }
  westFlagPositions.push([-39, -6], [-39, 8])
  eastFlagPositions.push([-39, -18], [-39, 20])
  const westFlags = createTricolorFlagField(westFlagPositions, groundY, { facing: Math.PI })
  const eastFlags = createTricolorFlagField(eastFlagPositions, groundY, { facing: 0 })
  // Gate flags are their own field: the park entrance is a 4.2m arch, so avenue
  // masts scaled next to it would tower over the thing they frame.
  const gateFlags = createTricolorFlagField(
    [
      [-5.4, 39],
      [3.4, 39],
    ],
    groundY,
    { poleHeight: 4.4, clothLength: 2.1, facing: Math.PI / 2 },
  )
  const flags = register(new THREE.Group(), 'paris-tricolor-flags')
  flags.add(westFlags.root, eastFlags.root, gateFlags.root)

  // Guinguette light strings over both quays, hung between the lamp posts.
  const festoonSpans: Array<[number, number, number]> = []
  for (let x = -63; x <= 63; x += 8) festoonSpans.push([x, -28.1, 8], [x, -47.9, 8])
  const festoon = register(createFestoonLights(festoonSpans, groundY + 3.6), 'paris-festoon-lights')

  const lamps = register(new THREE.Group(), 'paris-iron-lamps')
  const lampMaterial = new THREE.MeshStandardMaterial({ color: 0x344039 })
  const lightMaterial = new THREE.MeshStandardMaterial({
    color: 0xffd791,
    emissive: 0x5c3510,
    emissiveIntensity: 1,
  })
  const lampPositions: Array<[number, number]> = []
  for (let x = -67; x <= 67; x += 8) lampPositions.push([x, -28.1], [x, -47.9])
  for (let z = -12; z <= 48; z += 8) lampPositions.push([46, z], [58, z])
  // Batched: 50+ lamp posts as individual meshes dominated the world's object
  // count. StreetlightGlowController expands instanced bulbs into per-instance
  // glow sprites, so the night look is unchanged.
  const lampPoles = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.09, 0.13, 3.25, 8),
    lampMaterial,
    lampPositions.length,
  )
  const lampBulbs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.25, 8, 6),
    lightMaterial,
    lampPositions.length,
  )
  lampBulbs.userData.isLampBulb = true
  lampPoles.castShadow = true
  const lampMatrix = new THREE.Matrix4()
  const lampRotation = new THREE.Quaternion()
  const lampScale = new THREE.Vector3(1, 1, 1)
  lampPositions.forEach(([x, z], index) => {
    lampMatrix.compose(new THREE.Vector3(x, groundY + 1.62, z), lampRotation, lampScale)
    lampPoles.setMatrixAt(index, lampMatrix)
    lampMatrix.compose(new THREE.Vector3(x, groundY + 3.23, z), lampRotation, lampScale)
    lampBulbs.setMatrixAt(index, lampMatrix)
  })
  lampPoles.instanceMatrix.needsUpdate = true
  lampBulbs.instanceMatrix.needsUpdate = true
  lamps.add(lampPoles, lampBulbs)

  root.add(
    outskirts,
    lawn,
    riverbed,
    river,
    banks,
    promenade,
    bridges,
    plaza,
    louvre,
    pyramid,
    eiffel,
    arc,
    skyline.root,
    trees,
    gardens,
    terraces,
    avenues,
    entrance,
    traffic,
    boats,
    lamps,
    flags,
    festoon,
  )

  // Paris has no module-scope shared vegetation material like Sydney/Guangzhou: most
  // meshes (riverbanks, entrance, etc.) get a fresh `new THREE.MeshStandardMaterial(...)`
  // from the local `box()` helper or inline construction. The main lawn ground material
  // and the street-tree crown InstancedMesh material (shared foliage color across the
  // whole tree field) are both genuinely reusable and exposed here for season tinting.
  // The trunk material is intentionally excluded (brown bark tone, not seasonal foliage),
  // matching the Sydney/Guangzhou convention.
  const seasonalMaterials: readonly THREE.MeshStandardMaterial[] =
    lawn.material instanceof THREE.MeshStandardMaterial
      ? [lawn.material, treeCrownMaterial]
      : [treeCrownMaterial]

  return {
    root,
    seasonalMaterials,
    update(elapsedGameSeconds: number) {
      riverMaterial.opacity = 0.93 + Math.sin(elapsedGameSeconds * 0.7) * 0.025
      avenueCars.forEach((car, index) => {
        car.position.x = ((elapsedGameSeconds * (1.6 + index * 0.05) + index * 18 + 74) % 154) - 77
      })
      arcCars.forEach((car, index) => {
        car.position.z = ((elapsedGameSeconds * (1.15 + index * 0.06) + index * 17 + 42) % 86) - 25
        car.position.x = 52 + (index % 2 ? 1.45 : -1.45)
      })
      boatItems.forEach((boat, index) => {
        const direction = boat.userData.direction as number
        const wrappedX = ((elapsedGameSeconds * (0.72 + index * 0.07) + index * 27 + 78) % 160) - 80
        boat.position.x = direction > 0 ? wrappedX : -wrappedX
        boat.position.y = waterSurfaceY + 0.28 + Math.sin(elapsedGameSeconds * 1.3 + index) * 0.07
      })
      westFlags.update(elapsedGameSeconds)
      eastFlags.update(elapsedGameSeconds)
      gateFlags.update(elapsedGameSeconds)
      skyline.update(elapsedGameSeconds)
    },
    dispose() {
      root.removeFromParent()
    },
  }
}
