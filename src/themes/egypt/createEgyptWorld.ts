import * as THREE from 'three'

import { createEgyptBalloonFlock } from './egyptBalloonFlock'
import { createEgyptDuneGeometry } from './egyptDuneModel'
import type { WorldDefinition, WorldRuntime } from '../types'
import { placeLandmark } from '../shared/landmarkPlacement'

function createCanvas(w: number, h: number): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas.getContext('2d')
}

/** Sandstone block coursing for the flagship pyramid, wrapped around its 4 lateral faces. */
function createPyramidStoneTexture(): THREE.MeshStandardMaterial {
  const w = 256
  const h = 256
  const g = createCanvas(w, h)
  if (!g) return new THREE.MeshStandardMaterial({ color: 0xd9b877, roughness: 0.92 })
  g.fillStyle = '#dbb87a'
  g.fillRect(0, 0, w, h)
  const rows = 14
  const rowH = h / rows
  for (let row = 0; row < rows; row++) {
    const y = row * rowH
    const offset = (row % 2) * (w / 8)
    g.fillStyle = row % 2 === 0 ? '#e0bf82' : '#d3af6f'
    g.fillRect(0, y, w, rowH - 1)
    g.strokeStyle = 'rgba(120,92,52,0.4)'
    g.lineWidth = 1.5
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(w, y)
    g.stroke()
    for (let x = -offset; x < w; x += w / 4) {
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x, y + rowH)
      g.stroke()
    }
  }
  const tex = new THREE.CanvasTexture(g.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(4, 3)
  tex.anisotropy = 8
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88 })
}

/**
 * Wind-rippled desert sand.
 *
 * A single flat colour over a 112x78 plate is what made the park read as an
 * empty parking lot from the game camera. Long shallow dune ripples plus a few
 * broad tonal drifts give the sand a direction and a grain, and cost one
 * texture.
 */
function createSandTexture(): THREE.MeshStandardMaterial {
  const size = 256
  const g = createCanvas(size, size)
  // Keep the buildable desert a pale, low-saturation yellow. A deeper ochre
  // base swallows the ripple work into one heavy yellow field at game scale.
  if (!g) return new THREE.MeshStandardMaterial({ color: 0xf2e3be, roughness: 0.96 })
  g.fillStyle = '#f2e3be'
  g.fillRect(0, 0, size, size)
  // Broad circular blotches read as stains once the texture repeats. Keep the
  // large scale variation directional, like wind-combed sand.
  const drift = g.createLinearGradient(0, 0, size, size)
  drift.addColorStop(0, 'rgba(225, 203, 161, 0.1)')
  drift.addColorStop(0.45, 'rgba(255, 250, 235, 0.045)')
  drift.addColorStop(1, 'rgba(217, 192, 147, 0.1)')
  g.fillStyle = drift
  g.fillRect(0, 0, size, size)
  g.strokeStyle = 'rgba(208, 181, 133, 0.16)'
  g.lineWidth = 1.3
  for (let y = 0; y < size; y += 23) {
    g.beginPath()
    for (let x = 0; x <= size; x += 8) {
      const wobble = Math.sin((x / size) * Math.PI * 4 + y * 0.15) * 3.5
      if (x === 0) g.moveTo(x, y + wobble)
      else g.lineTo(x, y + wobble)
    }
    g.stroke()
  }
  const tex = new THREE.CanvasTexture(g.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1, 1)
  tex.anisotropy = 8
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.96 })
}

function createSandPlane(
  width: number,
  depth: number,
  centerX: number,
  centerZ: number,
): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(width, depth)
  geometry.rotateX(-Math.PI / 2)
  const uv = geometry.getAttribute('uv')
  for (let index = 0; index < uv.count; index += 1) {
    uv.setXY(
      index,
      (centerX + (uv.getX(index) - 0.5) * width) / 18,
      (centerZ + (uv.getY(index) - 0.5) * depth) / 18,
    )
  }
  uv.needsUpdate = true
  return new THREE.Mesh(geometry, materials.sand)
}

/** Cultivated Nile-valley farmland: crop rows banded across a fertile green. */
function createFarmlandTexture(): THREE.MeshStandardMaterial {
  const size = 128
  const g = createCanvas(size, size)
  if (!g) return new THREE.MeshStandardMaterial({ color: 0x76a94f, roughness: 0.94 })
  g.fillStyle = '#76a94f'
  g.fillRect(0, 0, size, size)
  const rows = ['#8cbe5c', '#689a46', '#9ccb69', '#7fb254']
  for (let index = 0; index * 8 < size; index += 1) {
    g.fillStyle = rows[index % rows.length]!
    g.fillRect(0, index * 8, size, 5)
  }
  g.fillStyle = 'rgba(56, 92, 40, 0.28)'
  for (let index = 0; index < 90; index += 1) {
    g.fillRect((index * 47) % size, (index * 29) % size, 3, 2)
  }
  const tex = new THREE.CanvasTexture(g.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(10, 1.6)
  tex.anisotropy = 8
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.94 })
}

const materials = {
  sand: createSandTexture(),
  farBank: new THREE.MeshStandardMaterial({ color: 0xdcbc7e, roughness: 0.95 }),
  farmland: createFarmlandTexture(),
  /** Fertile turf between the farmland and the water; the valley's green edge. */
  fertile: new THREE.MeshStandardMaterial({ color: 0x6ea653, roughness: 0.94 }),
  wetSand: new THREE.MeshStandardMaterial({ color: 0xbca06e, roughness: 0.98 }),
  river: new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.24,
    metalness: 0.06,
  }),
  shallows: new THREE.MeshStandardMaterial({
    color: 0x63bebd,
    roughness: 0.2,
    metalness: 0.04,
    transparent: true,
    opacity: 0.86,
  }),
  oasisWater: new THREE.MeshStandardMaterial({
    color: 0x49bcc0,
    roughness: 0.14,
    metalness: 0.06,
    transparent: true,
    opacity: 0.88,
  }),
  papyrusStalk: new THREE.MeshStandardMaterial({ color: 0x6f9c48, roughness: 0.92 }),
  papyrusTuft: new THREE.MeshStandardMaterial({ color: 0x9dc463, roughness: 0.9 }),
  lotusPad: new THREE.MeshStandardMaterial({ color: 0x4f9556, roughness: 0.9 }),
  lotusBloom: new THREE.MeshStandardMaterial({ color: 0xf2b5cd, roughness: 0.72 }),
  quayStone: new THREE.MeshStandardMaterial({ color: 0xd9c294, roughness: 0.9 }),
  mudBrick: new THREE.MeshStandardMaterial({ color: 0xe8d7b6, roughness: 0.95 }),
  templeStone: new THREE.MeshStandardMaterial({ color: 0xdcbc84, roughness: 0.9 }),
  sandstoneCourse: new THREE.MeshStandardMaterial({ color: 0xc99c5c, roughness: 0.94 }),
  shadowStone: new THREE.MeshStandardMaterial({ color: 0x6e5438, roughness: 0.96 }),
  paintedTrim: new THREE.MeshStandardMaterial({ color: 0x2f9c9e, roughness: 0.7 }),
  paintedAccent: new THREE.MeshStandardMaterial({ color: 0xc9552f, roughness: 0.72 }),
  lapis: new THREE.MeshStandardMaterial({ color: 0x2a55a0, roughness: 0.6 }),
  /** Sparse dry-land details, kept in small clusters with broad empty sand between them. */
  dryGrass: new THREE.MeshStandardMaterial({
    color: 0x9f8a54,
    roughness: 1,
    side: THREE.DoubleSide,
  }),
  desertShrub: new THREE.MeshStandardMaterial({ color: 0x77744b, roughness: 1 }),
  desertStone: new THREE.MeshStandardMaterial({ color: 0x9b815e, roughness: 1 }),
  deadWood: new THREE.MeshStandardMaterial({ color: 0x6f5337, roughness: 1 }),
  promenade: new THREE.MeshStandardMaterial({ color: 0xceb27c, roughness: 0.9 }),
  smallPyramid: new THREE.MeshStandardMaterial({ color: 0xc9a465, roughness: 0.9 }),
  pyramidCap: new THREE.MeshStandardMaterial({
    color: 0xe8c96a,
    metalness: 0.35,
    roughness: 0.35,
  }),
  sphinxStone: new THREE.MeshStandardMaterial({ color: 0xcfa96e, roughness: 0.85 }),
  // 脸盘比身体略亮：正交俯视下没有多少明暗变化可用，靠一点色阶把面部从身体里推出来。
  sphinxFace: new THREE.MeshStandardMaterial({ color: 0xdcbb84, roughness: 0.8 }),
  sphinxKohl: new THREE.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.6 }),
  sphinxMouth: new THREE.MeshStandardMaterial({ color: 0x8f6b46, roughness: 0.8 }),
  palmTrunk: new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.92 }),
  palmFrond: new THREE.MeshStandardMaterial({ color: 0x5f8a4f, roughness: 0.85 }),
  gate: new THREE.MeshStandardMaterial({ color: 0xc9915a, roughness: 0.7 }),
  gateGold: new THREE.MeshStandardMaterial({ color: 0xd9a840, metalness: 0.4, roughness: 0.35 }),
  torchPole: new THREE.MeshStandardMaterial({ color: 0x4a3a28, roughness: 0.85 }),
  torchFlame: new THREE.MeshStandardMaterial({
    color: 0xff9d3d,
    emissive: 0xff6a1f,
    emissiveIntensity: 0.65,
    roughness: 0.4,
  }),
  hull: new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.8 }),
  sail: new THREE.MeshStandardMaterial({ color: 0xf2ede0, side: THREE.DoubleSide, roughness: 0.7 }),
  camelBody: new THREE.MeshStandardMaterial({ color: 0xc9a06a, roughness: 0.85 }),
}

function register<T extends THREE.Object3D>(object: T, sceneElementId: string): T {
  object.userData.sceneElementId = sceneElementId
  return object
}

function enableShadows(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = child.userData.skipShadow !== true
      child.receiveShadow = true
    }
  })
}

/** Focal: the flagship pyramid — square-pyramid cone geometry with the sandstone block texture. */
function createGreatPyramid(): THREE.Group {
  const group = new THREE.Group()
  group.name = '胡夫金字塔'
  const stone = createPyramidStoneTexture()
  const body = new THREE.Mesh(new THREE.ConeGeometry(11, 13.5, 4), stone)
  body.rotation.y = Math.PI / 4
  // Three broad, low-poly courses make the bottom edge legible from the game
  // camera. They are deliberately only a few simple frustums instead of a
  // fully tessellated masonry skin, keeping this background landmark cheap.
  const courseDimensions: ReadonlyArray<readonly [top: number, bottom: number, y: number]> = [
    [10.8, 11.6, 0.16],
    [10.25, 10.8, 0.46],
    [9.7, 10.25, 0.76],
  ]
  for (const [top, bottom, y] of courseDimensions) {
    const course = new THREE.Mesh(
      new THREE.CylinderGeometry(top, bottom, 0.32, 4),
      materials.sandstoneCourse,
    )
    course.rotation.y = Math.PI / 4
    course.position.y = y
    course.userData.landmarkDetail = 'pyramid-stone-course'
    group.add(course)
  }
  body.position.y = 7.83
  const capstone = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.1, 4), materials.pyramidCap)
  capstone.rotation.y = Math.PI / 4
  capstone.position.y = 14.58

  // A dark recessed entry and its sandstone surround retain a readable front
  // face without a texture decal or a high-density facade mesh.
  const entryFrame = new THREE.Mesh(new THREE.BoxGeometry(3.1, 2.6, 0.42), materials.templeStone)
  entryFrame.position.set(0, 1.55, -10.25)
  const entry = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.85, 0.16), materials.shadowStone)
  entry.position.set(0, 1.2, -10.48)
  entry.userData.landmarkDetail = 'pyramid-entry'
  group.add(body, capstone, entryFrame, entry)
  return group
}

function createSmallPyramid(radius: number, height: number): THREE.Group {
  const group = new THREE.Group()
  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius + 0.55, 0.36, 4),
    materials.sandstoneCourse,
  )
  plinth.rotation.y = Math.PI / 4
  plinth.position.y = 0.18
  plinth.userData.landmarkDetail = 'pyramid-stone-course'
  const mesh = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 4), materials.smallPyramid)
  mesh.rotation.y = Math.PI / 4
  mesh.position.y = height / 2 + 0.36
  group.add(plinth, mesh)
  return group
}

/**
 * 吉萨三塔——**每座各自是一个可独立摆放的地标**。
 *
 * 原先三塔合并在一个 `giza-pyramids` 组里，编辑器只能整体挪动；而三塔之间的间距与
 * 斜排角度恰恰是这片构图的关键，调不了相对关系等于调不了构图。拆开后外层组只负责
 * 归拢，不再持有坐标。
 */
function createPyramids(definition: Readonly<WorldDefinition>): THREE.Group {
  const group = new THREE.Group()
  group.name = '吉萨金字塔群'
  group.add(
    placeLandmark(createGreatPyramid(), definition, 'giza-great-pyramid'),
    placeLandmark(createSmallPyramid(7.5, 9.5), definition, 'giza-second-pyramid'),
    placeLandmark(createSmallPyramid(5, 6.5), definition, 'giza-third-pyramid'),
  )
  return group
}

/** Blue/gold nemes-stripe headdress texture, so the sphinx reads distinctly from a building even top-down. */
function createNemesTexture(): THREE.MeshStandardMaterial {
  const size = 64
  const g = createCanvas(size, size)
  if (!g) return new THREE.MeshStandardMaterial({ color: 0x2f5f8c, roughness: 0.5 })
  g.fillStyle = '#e8c96a'
  g.fillRect(0, 0, size, size)
  g.fillStyle = '#2f5f8c'
  const band = size / 6
  for (let i = 0; i < size; i += band * 2) {
    g.fillRect(0, i, size, band)
  }
  const tex = new THREE.CanvasTexture(g.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1, 3)
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 })
}

/**
 * City-level Sphinx landmark: reclining lion body + human head with nemes
 * headdress. Paws extend well forward of the body and the headdress uses a
 * gold/blue striped texture distinct from the sandstone body, so the
 * silhouette reads as "a creature lying down" rather than "a small building"
 * even from the game's steep top-down default camera (scale spec rule 4:
 * differentiate via silhouette/color, not just shape labels).
 */
function createSphinx(definition: Readonly<WorldDefinition>): THREE.Group {
  const group = placeLandmark(new THREE.Group(), definition, 'great-sphinx')
  group.name = '狮身人面像'
  const stone = materials.sphinxStone
  const nemes = createNemesTexture()

  const body = new THREE.Mesh(new THREE.BoxGeometry(8, 2.4, 3.2), stone)
  body.position.set(0.6, 1.5, 0)
  const chest = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.8, 3.0), stone)
  chest.position.set(-3.6, 1.9, 0)
  group.add(body, chest)
  for (const z of [-1.15, 1.15]) {
    const paw = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.7, 1.05), stone)
    paw.position.set(-5.9, 0.45, z)
    group.add(paw)
  }

  // 头球要完全藏在头巾里（只露前面的脸），所以半径压到 1.22——1.35 时球顶会从
  // 头巾的窄口捅出来，正面看是条纹布中间开了个肉色的洞。
  const head = new THREE.Mesh(new THREE.SphereGeometry(1.22, 12, 8), stone)
  head.scale.set(0.85, 1, 0.85)
  head.position.set(-4.1, 4.1, 0)
  group.add(head)

  // 五官。原先头部只是一个光球，配上聂美斯头巾也读不出"人面"——在默认的正交俯视
  // 镜头下更像一颗石球。真人尺度的细节在这个视距下会整个消失，所以五官全部按
  // "剪影可读"来做：一块微内凹的平脸把球面切开，眼线（古埃及眼妆的那条外挑黑线）
  // 是最强的识别信号，鼻梁与嘴用浅浮雕把脸的中轴立起来。狮身朝 -x，脸也朝 -x。
  const face = new THREE.Group()
  face.position.set(-4.1, 4.1, 0)
  const faceStone = materials.sphinxFace
  // 平脸盘：埃及雕像的面部是接近平面的，球面直接当脸会显得像动物吻部。
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.72, 1.36), faceStone)
  plate.position.set(-1.12, -0.05, 0)
  face.add(plate)
  // 眼线：外挑的那一笔比眼球本身更能读出埃及味，也是俯视下唯一还看得见的细节。
  for (const z of [-0.42, 0.42]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.46), materials.sphinxKohl)
    eye.position.set(-1.38, 0.3, z)
    face.add(eye)
    // 外挑的眼线：古埃及眼妆那一笔，是俯视远景下唯一还能读出"人面"的细节。
    const kohl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.34), materials.sphinxKohl)
    kohl.position.set(-1.36, 0.32, z * 1.82)
    face.add(kohl)
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.13, 0.54), materials.sphinxKohl)
    brow.position.set(-1.36, 0.6, z)
    face.add(brow)
  }
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.56, 0.28), faceStone)
  nose.position.set(-1.42, -0.06, 0)
  face.add(nose)
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.15, 0.6), materials.sphinxMouth)
  mouth.position.set(-1.36, -0.54, 0)
  face.add(mouth)
  const chin = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.34, 0.76), faceStone)
  chin.position.set(-1.28, -0.86, 0)
  face.add(chin)
  // 额带：头巾压在前额上的那一道，把"布"和"脸"分开——原先是一块架在头顶的方块，
  // 从正面看只是屋檐，读不出额头。
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 1.42), nemes)
  band.position.set(-1.24, 0.88, 0)
  face.add(band)
  group.add(face)

  // 聂美斯头巾要**框住**脸、而不是盖住它：第一版冠冕半径 1.5 比头还宽，且与头同心，
  // 于是从正面看整张脸被一个大圆盘压在下面（连带把五官全埋了）。往后挪 0.22、收窄
  // 半径，让它退到面部之后；额带同样收窄 x、拉长 z，读成一条横过头顶的箍而不是屋檐。
  // 锥度必须**上窄下阔**：聂美斯是一块从头顶垂到肩上的布，越往下越张开。第一版做成了
  // 上宽下窄（1.42 → 1.12），于是俯视时是一个盖住整个头的大条纹圆盘，既不像头巾也把
  // 脸埋了。倒过来之后，从上方看只剩一小块条纹顶，张开的下摆搭在肩上。
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 1.52, 1.5, 12), nemes)
  crown.position.set(-3.92, 4.82, 0)
  group.add(crown)
  for (const z of [-1.2, 1.2]) {
    const lappet = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.6, 0.85), nemes)
    lappet.position.set(-3.2, 2.9, z)
    group.add(lappet)
  }
  const beard = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 1.5, 8), stone)
  beard.position.set(-4.55, 3.0, 0)
  beard.rotation.z = 0.15
  group.add(beard)

  return group
}

type OasisPlantKind = 'date-palm' | 'shrub'

function createOasisPlant(x: number, z: number, scale: number, kind: OasisPlantKind): THREE.Group {
  const tree = new THREE.Group()
  tree.userData.plantKind = kind
  if (kind === 'shrub') {
    const shrub = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.55 * scale, 0),
      materials.palmFrond,
    )
    shrub.position.y = 0.5 * scale
    shrub.scale.y = 0.72
    tree.add(shrub)
  } else {
    const trunkHeight = 4.6 * scale
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22 * scale, 0.4 * scale, trunkHeight, 7),
      materials.palmTrunk,
    )
    trunk.position.y = trunkHeight / 2
    trunk.rotation.z = 0.05
    tree.add(trunk)
    for (let leafIndex = 0; leafIndex < 7; leafIndex += 1) {
      const angle = (leafIndex / 7) * Math.PI * 2
      const leaf = new THREE.Mesh(
        new THREE.ConeGeometry(0.5 * scale, 3.2 * scale, 4),
        materials.palmFrond,
      )
      leaf.position.set(
        Math.cos(angle) * 1.0 * scale,
        trunkHeight + 0.1,
        Math.sin(angle) * 1.0 * scale,
      )
      leaf.rotation.set(0, -angle, Math.PI / 2)
      tree.add(leaf)
    }
    const dateCluster = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.28 * scale, 0),
      materials.gateGold,
    )
    dateCluster.position.y = trunkHeight - 0.3
    tree.add(dateCluster)
  }
  tree.position.set(x, 0.4, z)
  return tree
}

type PlantPlacement = readonly [x: number, z: number, scale: number, kind: OasisPlantKind]

/**
 * Batched palm/shrub field.
 *
 * A single palm from `createOasisPlant` is nine meshes (trunk, seven fronds, a
 * date cluster). The valley now wants sixty-odd of them along the banks and
 * around every oasis, which as individual meshes would have tripled the world's
 * draw calls — here the whole field is four `InstancedMesh` objects instead.
 * `createOasisPlant` is kept for the handful of hand-placed park trees whose
 * per-plant `plantKind` grouping other code reads.
 */
function createPalmField(plants: readonly PlantPlacement[], groundY: number): THREE.Group {
  const group = new THREE.Group()
  const palms = plants.filter(([, , , kind]) => kind === 'date-palm')
  const shrubs = plants.filter(([, , , kind]) => kind === 'shrub')
  const frondsPerPalm = 7

  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.22, 0.4, 4.6, 7),
    materials.palmTrunk,
    Math.max(palms.length, 1),
  )
  const fronds = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.5, 3.2, 4),
    materials.palmFrond,
    Math.max(palms.length * frondsPerPalm, 1),
  )
  const clusters = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.28, 0),
    materials.gateGold,
    Math.max(palms.length, 1),
  )
  const bushes = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.55, 0),
    materials.palmFrond,
    Math.max(shrubs.length, 1),
  )

  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion()
  const euler = new THREE.Euler()
  palms.forEach(([x, z, scale], index) => {
    const trunkHeight = 4.6 * scale
    const uniform = new THREE.Vector3(scale, scale, scale)
    rotation.setFromEuler(euler.set(0, 0, 0.05))
    matrix.compose(new THREE.Vector3(x, groundY + trunkHeight / 2, z), rotation, uniform)
    trunks.setMatrixAt(index, matrix)
    for (let frond = 0; frond < frondsPerPalm; frond += 1) {
      const angle = (frond / frondsPerPalm) * Math.PI * 2
      rotation.setFromEuler(euler.set(0, -angle, Math.PI / 2))
      matrix.compose(
        new THREE.Vector3(
          x + Math.cos(angle) * scale,
          groundY + trunkHeight + 0.1,
          z + Math.sin(angle) * scale,
        ),
        rotation,
        uniform,
      )
      fronds.setMatrixAt(index * frondsPerPalm + frond, matrix)
    }
    rotation.identity()
    matrix.compose(new THREE.Vector3(x, groundY + trunkHeight - 0.3, z), rotation, uniform)
    clusters.setMatrixAt(index, matrix)
  })
  rotation.identity()
  shrubs.forEach(([x, z, scale], index) => {
    matrix.compose(
      new THREE.Vector3(x, groundY + 0.5 * scale, z),
      rotation,
      new THREE.Vector3(scale, scale * 0.72, scale),
    )
    bushes.setMatrixAt(index, matrix)
  })

  for (const mesh of [trunks, fronds, clusters, bushes]) {
    mesh.instanceMatrix.needsUpdate = true
    group.add(mesh)
  }
  group.userData.isSwayGroup = true
  return group
}

function createOasisVegetation(): THREE.Group {
  const group = register(new THREE.Group(), 'egypt-oasis-vegetation')
  group.name = '棕榈绿洲植被'
  const positions: ReadonlyArray<readonly [number, number, number, OasisPlantKind]> = [
    [-46, 30, 1.1, 'date-palm'],
    [-40, 22, 0.85, 'date-palm'],
    [-44, 12, 0.7, 'shrub'],
    [40, 26, 1.0, 'date-palm'],
    [45, 16, 0.8, 'date-palm'],
    [42, 6, 0.65, 'shrub'],
    [-30, 40, 0.9, 'date-palm'],
    [30, 38, 0.95, 'date-palm'],
    [10, 43, 0.7, 'shrub'],
    [-10, 43, 0.7, 'shrub'],
    [0, -2, 1.05, 'date-palm'],
    [8, -3, 0.6, 'shrub'],
  ]
  positions.forEach(([x, z, scale, kind]) => group.add(createOasisPlant(x, z, scale, kind)))
  group.userData.isSwayGroup = true
  return group
}

/**
 * Date-palm groves worked into the far-bank farmland and behind the village, so
 * the fertile strip has canopy height and not just flat green.
 */
const NILE_GROVE_PLANTS: readonly PlantPlacement[] = [
  [-52, -42.5, 1.05, 'date-palm'],
  [-44, -41.5, 0.9, 'date-palm'],
  [-36, -42.8, 1, 'date-palm'],
  [-22, -41.8, 0.95, 'date-palm'],
  [-14, -42.6, 0.85, 'date-palm'],
  [16, -41.6, 1, 'date-palm'],
  [24, -42.8, 0.9, 'date-palm'],
  [34, -41.5, 1.05, 'date-palm'],
  [48, -42.4, 0.95, 'date-palm'],
  [-49, -56, 1.1, 'date-palm'],
  [-35, -56.4, 0.95, 'date-palm'],
  [-9, -50, 1, 'date-palm'],
  [12, -51, 1.05, 'date-palm'],
  [38, -56.2, 0.9, 'date-palm'],
  [53, -55.4, 1, 'date-palm'],
  [-18, -46, 0.6, 'shrub'],
  [20, -46.4, 0.6, 'shrub'],
  [-56, -46, 0.65, 'shrub'],
]

/**
 * 对岸水线：玩家看到的那条岸缘，由绿洲农田的绿边独占。
 *
 * 外围沙漠、对岸沙丘、绿边原先近端**全部**正好收在 z = -38：三张朝 +z 的立面完全
 * 共面，深度缓冲每帧挑一张赢，对岸水边就出现一条横贯全屏、永不停止的闪烁带。
 * 现在让沙漠和沙丘依次后退、藏到绿边（底面 +0.21、顶面 +0.55）下面——可见的顶面
 * 一点没动，共面立面没了。
 *
 * ⚠ 改这三个数时必须一起改：任意两块的近端一旦重新对齐，闪烁就会原样回来。
 * `createEgyptWorld` 的共面立面回归测试守着这条。
 */
const FAR_BANK_WATERLINE_Z = -38
/** 外围沙漠退 10cm：立面落在绿边正下方，只在绿边底面以下露出一道背景沙墙。 */
const OUTER_DESERT_FAR_EDGE_Z = FAR_BANK_WATERLINE_Z - 0.1
/** 对岸沙丘再退 20cm：立面整张埋进外围沙漠与绿边里，完全看不见。 */
const FAR_BANK_NEAR_EDGE_Z = FAR_BANK_WATERLINE_Z - 0.3
const FAR_BANK_BACK_Z = -58

/**
 * The green Nile.
 *
 * Egypt is a desert with a ribbon of farmland down the middle, and the scene
 * was missing the ribbon entirely. Both banks get a fertile turf edge and, on
 * the far side, banded crop fields — which is also what makes the sand around
 * them read as desert instead of as blank ground.
 */
function createNileGreenBelt(groundY: number): THREE.Group {
  const group = register(new THREE.Group(), 'nile-green-belt')
  group.name = '尼罗河两岸绿洲农田'

  const farField = new THREE.Mesh(new THREE.BoxGeometry(200, 0.3, 7.6), materials.farmland)
  farField.position.set(0, groundY - 0.06, -44)
  // The turf lips run the full width of the backdrop, so the fertile ribbon
  // follows the river off both horizons the way the real valley does.
  const turfY = groundY + 0.015
  const wetSandY = turfY + 0.012
  const farEdge = createShoreRibbon(FAR_BANK_WATERLINE_Z, 2.6, -1, turfY, materials.fertile)
  const farWetSand = createShoreRibbon(
    FAR_BANK_WATERLINE_Z - 0.015,
    0.62,
    -1,
    wetSandY,
    materials.wetSand,
  )

  // Near bank: a narrower turf lip so the player's buildable sand starts right
  // behind it rather than being swallowed by scenery.
  const nearEdge = createShoreRibbon(-26.1, 3, 1, turfY, materials.fertile)
  const nearWetSand = createShoreRibbon(-26.115, 0.58, 1, wetSandY, materials.wetSand)

  group.add(farField, farEdge, nearEdge, farWetSand, nearWetSand)
  return group
}

function createShoreRibbon(
  waterlineZ: number,
  width: number,
  landDirection: -1 | 1,
  surfaceY: number,
  material: THREE.Material,
): THREE.Mesh {
  const segments = 28
  const positions: number[] = []
  const indices: number[] = []
  for (let segment = 0; segment <= segments; segment += 1) {
    const t = segment / segments
    const x = -210 + t * 420
    const variation = Math.abs(Math.sin(t * Math.PI * 7) * 0.22 + Math.sin(t * Math.PI * 17) * 0.08)
    const waterEdge = waterlineZ + landDirection * variation
    const landEdge = waterlineZ + landDirection * (width + variation * 1.8)
    positions.push(x, surfaceY, waterEdge, x, surfaceY, landEdge)
    if (segment < segments) {
      const offset = segment * 2
      if (landDirection < 0) {
        indices.push(offset, offset + 2, offset + 3, offset, offset + 3, offset + 1)
      } else {
        indices.push(offset, offset + 3, offset + 2, offset, offset + 1, offset + 3)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return new THREE.Mesh(geometry, material)
}

/** Instanced papyrus thicket: a stalk bundle plus its splayed fan crown. */
function createPapyrusBeds(groundY: number): THREE.Group {
  const group = register(new THREE.Group(), 'nile-papyrus-beds')
  group.name = '尼罗河纸莎草丛'
  const clumps: Array<[number, number, number]> = []
  for (let x = -54; x <= 54; x += 4.5) {
    const jitter = ((x * 7) % 5) * 0.3
    clumps.push([x + jitter, -26.6 - ((x * 3) % 3) * 0.35, 0.85 + ((x * 11) % 4) * 0.12])
    clumps.push([x - jitter, -37.4 + ((x * 5) % 3) * 0.35, 0.8 + ((x * 13) % 4) * 0.12])
  }

  const stalks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.07, 0.11, 2.5, 5),
    materials.papyrusStalk,
    clumps.length * 3,
  )
  const tufts = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.42, 0),
    materials.papyrusTuft,
    clumps.length * 3,
  )
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion()
  const axis = new THREE.Vector3(0, 0, 1)
  clumps.forEach(([x, z, scale], clumpIndex) => {
    for (let stalk = 0; stalk < 3; stalk += 1) {
      const index = clumpIndex * 3 + stalk
      const lean = (stalk - 1) * 0.12
      const offsetX = (stalk - 1) * 0.32
      const offsetZ = (stalk % 2 === 0 ? 0.2 : -0.22) * scale
      rotation.setFromAxisAngle(axis, lean)
      matrix.compose(
        new THREE.Vector3(x + offsetX, groundY + 1.2 * scale, z + offsetZ),
        rotation,
        new THREE.Vector3(scale, scale, scale),
      )
      stalks.setMatrixAt(index, matrix)
      matrix.compose(
        new THREE.Vector3(x + offsetX + lean * 2, groundY + 2.45 * scale, z + offsetZ),
        rotation,
        new THREE.Vector3(scale, scale * 0.8, scale),
      )
      tufts.setMatrixAt(index, matrix)
    }
  })
  stalks.instanceMatrix.needsUpdate = true
  tufts.instanceMatrix.needsUpdate = true
  group.add(stalks, tufts)
  group.userData.isSwayGroup = true
  return group
}

/** Floating lotus pads with the occasional bloom, scattered over still water. */
function createLotusRafts(
  spots: readonly (readonly [x: number, z: number])[],
  waterY: number,
): THREE.Group {
  const group = new THREE.Group()
  const pads = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.62, 0.62, 0.06, 9),
    materials.lotusPad,
    spots.length,
  )
  const bloomSpots = spots.filter((_, index) => index % 3 === 0)
  const blooms = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.24, 0.42, 6),
    materials.lotusBloom,
    bloomSpots.length,
  )
  const matrix = new THREE.Matrix4()
  const identity = new THREE.Quaternion()
  const unitScale = new THREE.Vector3(1, 1, 1)
  spots.forEach(([x, z], index) => {
    const scale = 0.8 + ((index * 7) % 5) * 0.12
    matrix.compose(
      new THREE.Vector3(x, waterY + 0.32, z),
      identity,
      new THREE.Vector3(scale, 1, scale),
    )
    pads.setMatrixAt(index, matrix)
  })
  bloomSpots.forEach(([x, z], index) => {
    matrix.compose(new THREE.Vector3(x + 0.2, waterY + 0.55, z + 0.15), identity, unitScale)
    blooms.setMatrixAt(index, matrix)
  })
  pads.instanceMatrix.needsUpdate = true
  blooms.instanceMatrix.needsUpdate = true
  pads.userData.skipShadow = true
  blooms.userData.skipShadow = true
  group.add(pads, blooms)
  return group
}

/**
 * Spring-fed oasis pool: turquoise water in a damp green rim, ringed by date
 * palms. Scaled from a single disc so the same builder makes both the small
 * sacred pool by the pyramids and the long lagoons at the map edges.
 */
function createOasisPool(
  x: number,
  z: number,
  radiusX: number,
  radiusZ: number,
  groundY: number,
): THREE.Group {
  const pool = new THREE.Group()
  // Three stacked discs whose *top* faces are 2cm apart: damp green rim lowest,
  // then the turquoise shallow shelf, then the deeper centre. Ordering by top
  // face (not by centre) is what keeps the water visible instead of letting the
  // taller rim swallow it.
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.5, 24), materials.fertile)
  rim.position.set(x, groundY - 0.15, z)
  rim.scale.set(radiusX + 1.9, 1, radiusZ + 1.9)
  rim.receiveShadow = true

  const shallow = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.5, 24), materials.shallows)
  shallow.position.set(x, groundY - 0.13, z)
  shallow.scale.set(radiusX, 1, radiusZ)

  const deep = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.5, 24), materials.oasisWater)
  deep.position.set(x, groundY - 0.12, z)
  deep.scale.set(radiusX * 0.62, 1, radiusZ * 0.62)

  pool.add(rim, shallow, deep)
  return pool
}

/**
 * Palm/shrub ring that frames an oasis pool. Returned as placements rather than
 * meshes so every pool's greenery joins the one batched palm field.
 */
/**
 * 一片绿洲：池子 + 环池棕榈 + 莲叶（+ 可选的引水渠）打包成一个可整体挪动的地标。
 *
 * **组成部分必须全部住在这个组里、按组内原点建。** 拆分过程中这条被违反了两次，
 * 每次都是同一种症状——"看着是一体、数据上是两处"，挪一下就散架：
 *
 * - 环池棕榈原先并进了全场共享的 `createPalmField()` 实例化批次，挪池子树留原地；
 * - 莲叶原先在共享的 `oases` 组里用绝对坐标写死，挪池子莲叶留原地。
 *
 * 代价是每片绿洲多一个 `InstancedMesh` 批次，可忽略。
 *
 * ⚠ 本组**不能**标 `isSwayGroup`：`WindSwayController` 会把标记组的每个直接子节点
 * 都注册成摆动目标，池子会跟着一起转——薄水面一倾斜就忽隐忽现。棕榈的摆动由
 * `createPalmField()` 自己标记、逐实例绕各自树干摆，与池子无关。
 */
function createOasisLandmark(
  definition: Readonly<WorldDefinition>,
  landmarkId: string,
  name: string,
  radiusX: number,
  radiusZ: number,
  groundY: number,
  lotusOffsets: readonly (readonly [x: number, z: number])[],
  canalToRiverZ?: number,
): THREE.Group {
  const group = placeLandmark(new THREE.Group(), definition, landmarkId)
  group.name = name
  group.add(createOasisPool(0, 0, radiusX, radiusZ, groundY))
  group.add(createPalmField(oasisRingPlants(0, 0, radiusX, radiusZ), groundY))
  // `createOasisPool` 把水面放在地表 +0.13，`createLotusRafts` 又把叶片浮在给它的
  // 高度 +0.32——这两个常量必须一起算，否则莲叶会陷进水里或飘在空中。
  group.add(createLotusRafts(lotusOffsets, groundY + 0.13 - 0.32))

  if (canalToRiverZ !== undefined) {
    // 引水渠：从尼罗河浅滩引到圣池。**长度按池子当前的世界坐标现算**，而不是写死——
    // 池子在编辑器里被往南北挪之后，写死长度的渠不是够不着河、就是插进河里。
    const placement = definition.landmarks.find(({ id }) => id === landmarkId)
    const poolZ = placement ? placement.position[2] : 0
    const nearZ = -radiusZ + 1.6
    const farZ = canalToRiverZ - poolZ
    const length = Math.max(2, nearZ - farZ)
    const centerZ = (nearZ + farZ) / 2
    // 渠首要伸进池子里 1.6，所以渠的两层和池子的三层是叠着的：**四个顶面必须两两
    // 错开**（池子是 +0.52 / +0.54 / +0.55），否则叠合处深度缓冲会打架。渠自己保持
    // 岸比水低 2cm 的关系。
    const bank = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.5, length), materials.fertile)
    bank.position.set(-1, groundY - 0.16, centerZ)
    bank.receiveShadow = true
    const water = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.5, length), materials.shallows)
    water.position.set(-1, groundY - 0.14, centerZ)
    group.add(bank, water)
  }
  return group
}

function oasisRingPlants(x: number, z: number, radiusX: number, radiusZ: number): PlantPlacement[] {
  const ring: PlantPlacement[] = []
  const count = 7
  for (let index = 0; index < count; index += 1) {
    // The alternating scale keeps the ring from reading as a mechanical circle.
    const angle = (index / count) * Math.PI * 2 + 0.4
    ring.push([
      x + Math.cos(angle) * (radiusX + 2.4),
      z + Math.sin(angle) * (radiusZ + 2.4),
      index % 3 === 2 ? 0.6 : 0.85 + (index % 2) * 0.2,
      index % 3 === 2 ? 'shrub' : 'date-palm',
    ])
  }
  return ring
}

/**
 * Nubian riverside village.
 *
 * Whitewashed mud-brick cubes under shallow domes, each banded in one of the
 * painted colours real Nubian houses use — indigo, turquoise, ochre, terracotta.
 * This is the localised architecture the desert bank was missing, and it is the
 * only strongly chromatic mass on the far side of the water.
 */
/** 河西村落的房屋，坐标相对本组原点。 */
const WEST_VILLAGE_HOUSES: ReadonlyArray<[x: number, z: number, width: number, yaw: number]> = [
  [-10, 0.4, 4.4, 0.2],
  [-4, 2.6, 3.4, -0.15],
  [-4.5, -3, 3.8, 0.32],
  [2.5, 0.2, 3, -0.22],
  [9, 2.4, 3.6, 0.12],
  [7.5, -3.4, 3.2, -0.3],
]

/** 河东村落的房屋，坐标相对本组原点。 */
const EAST_VILLAGE_HOUSES: ReadonlyArray<[x: number, z: number, width: number, yaw: number]> = [
  [-10, 1.8, 4.2, -0.28],
  [-9, -3.4, 3.2, 0.18],
  [-2.5, -0.4, 3.6, -0.1],
  [4, 2.2, 3, 0.26],
  [5, -3, 3.8, -0.18],
  [11, 0, 3.4, 0.22],
]

/**
 * 一簇努比亚民居。
 *
 * 原先东西两簇合在一个 `nubian-river-village` 组里、坐标全用绝对值，编辑器里只能
 * 整体挪；拆成两个地标后每簇能各自沿河岸调位置。房屋坐标改成相对本组原点。
 */
function createVillageCluster(
  definition: Readonly<WorldDefinition>,
  landmarkId: string,
  name: string,
  houses: ReadonlyArray<[x: number, z: number, width: number, yaw: number]>,
): THREE.Group {
  const group = placeLandmark(new THREE.Group(), definition, landmarkId)
  group.name = name
  const trims = [materials.lapis, materials.paintedTrim, materials.paintedAccent]
  houses.forEach(([x, z, width, yaw], index) => {
    const house = new THREE.Group()
    const height = 2.6 + (index % 3) * 0.5
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, width * 0.82),
      materials.mudBrick,
    )
    body.position.y = height / 2
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(width * 0.42, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      materials.mudBrick,
    )
    dome.position.y = height
    // Painted band at the eaves plus a matching door — the village's colour note.
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.16, 0.42, width * 0.82 + 0.16),
      trims[index % trims.length]!,
    )
    band.position.y = height - 0.34
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.26, height * 0.52, 0.14),
      trims[(index + 1) % trims.length]!,
    )
    door.position.set(0, height * 0.26, width * 0.41 + 0.06)
    house.add(body, dome, band, door)
    house.position.set(x, 0, z)
    house.rotation.y = yaw
    group.add(house)
  })
  return group
}

/**
 * Riverside temple: pylon gate, painted papyrus-capital colonnade, and a pair
 * of gilded obelisks. Gives the far bank a landmark of its own so the eye has
 * somewhere to travel beyond the pyramids.
 */
function createRiverTemple(definition: Readonly<WorldDefinition>): THREE.Group {
  const group = placeLandmark(new THREE.Group(), definition, 'nile-river-temple')
  group.name = '尼罗河神庙'

  // Raised stone terrace tying the whole precinct together.
  const terrace = new THREE.Mesh(new THREE.BoxGeometry(21, 0.7, 9.4), materials.templeStone)
  terrace.position.set(0, 0.35, -1.4)
  group.add(terrace)

  // Battered pylon towers flanking the river-facing gateway.
  for (const side of [-1, 1]) {
    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(2.4, 3.4, 8.6, 4),
      materials.templeStone,
    )
    tower.rotation.y = Math.PI / 4
    tower.position.set(side * 5.2, 5, 2)
    tower.scale.z = 0.55
    group.add(tower)
    // Painted flagstaff banners on the pylon face, as the temples carried.
    const banner = new THREE.Mesh(new THREE.BoxGeometry(0.62, 5, 0.24), materials.paintedAccent)
    banner.position.set(side * 5.2, 6.2, 3.35)
    group.add(banner)
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.5, 2.6), materials.templeStone)
  lintel.position.set(0, 7.15, 2)
  const wingedDisc = new THREE.Mesh(new THREE.BoxGeometry(4, 0.85, 0.28), materials.paintedTrim)
  wingedDisc.position.set(0, 7.15, 3.4)
  const gatewayShadow = new THREE.Mesh(new THREE.BoxGeometry(3.1, 3.7, 0.16), materials.shadowStone)
  gatewayShadow.position.set(0, 3.35, 3.36)
  gatewayShadow.userData.landmarkDetail = 'temple-gateway-recess'
  group.add(lintel, wingedDisc, gatewayShadow)

  // Hypostyle colonnade behind the gate, capitals painted in alternating hues,
  // capped by an architrave so the six columns read as one hall.
  const capitalMaterials = [materials.paintedTrim, materials.paintedAccent, materials.lapis]
  for (let index = 0; index < 6; index += 1) {
    const columnX = -5 + (index % 3) * 5
    const columnZ = -1.6 - Math.floor(index / 3) * 3.6
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.78, 0.98, 6, 10),
      materials.templeStone,
    )
    shaft.position.set(columnX, 3.7, columnZ)
    const capital = new THREE.Mesh(
      new THREE.CylinderGeometry(1.35, 0.78, 1.5, 10),
      capitalMaterials[index % capitalMaterials.length]!,
    )
    capital.position.set(columnX, 7.45, columnZ)
    group.add(shaft, capital)
  }
  for (const architraveZ of [-1.6, -5.2]) {
    const architrave = new THREE.Mesh(new THREE.BoxGeometry(13, 0.85, 2.4), materials.templeStone)
    architrave.position.set(0, 8.6, architraveZ)
    group.add(architrave)
  }

  // Close the colonnade with a flat roof and a compact rear sanctuary. The
  // stepped cornice supplies a second silhouette tier without turning this
  // far-bank model into a high-detail building.
  const hallRoof = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.65, 7.4), materials.templeStone)
  hallRoof.position.set(0, 9.15, -3.4)
  hallRoof.userData.landmarkDetail = 'temple-flat-roof'
  const roofCornice = new THREE.Mesh(
    new THREE.BoxGeometry(14.4, 0.28, 7.9),
    materials.sandstoneCourse,
  )
  roofCornice.position.set(0, 9.55, -3.4)
  const sanctuary = new THREE.Mesh(new THREE.BoxGeometry(7.4, 4.3, 3.1), materials.templeStone)
  sanctuary.position.set(0, 2.5, -7.5)
  const sanctuaryDoor = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3, 0.18), materials.shadowStone)
  sanctuaryDoor.position.set(0, 2.25, -5.88)
  sanctuaryDoor.userData.landmarkDetail = 'temple-sanctuary-door'
  group.add(hallRoof, roofCornice, sanctuary, sanctuaryDoor)

  for (const side of [-1, 1]) {
    const obelisk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.68, 8.4, 4),
      materials.templeStone,
    )
    obelisk.rotation.y = Math.PI / 4
    obelisk.position.set(side * 9.2, 4.9, 4.2)
    const pyramidion = new THREE.Mesh(new THREE.ConeGeometry(0.56, 1, 4), materials.pyramidCap)
    pyramidion.rotation.y = Math.PI / 4
    pyramidion.position.set(side * 9.2, 9.6, 4.2)
    group.add(obelisk, pyramidion)
  }

  return group
}

/**
 * Stone landing stage on the near bank: stepped quay down to the water with
 * mooring posts, so the promenade meets the Nile instead of just stopping.
 */
function createRiverQuay(groundY: number, waterLevel: number): THREE.Group {
  const group = register(new THREE.Group(), 'nile-stone-quay')
  group.name = '尼罗河石砌码头'
  for (const centerX of [-30, 16]) {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(13, 0.5, 3.4), materials.quayStone)
    deck.position.set(centerX, groundY - 0.05, -25.4)
    group.add(deck)
    for (let step = 0; step < 3; step += 1) {
      const tread = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.34, 1), materials.quayStone)
      tread.position.set(centerX, groundY - 0.24 - step * 0.3, -26.6 - step * 0.9)
      group.add(tread)
    }
    for (const offset of [-5.6, 5.6]) {
      const bollard = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.3, 1.1, 8),
        materials.quayStone,
      )
      bollard.position.set(centerX + offset, groundY + 0.5, -25.4)
      group.add(bollard)
    }
  }
  const mooredHull = new THREE.Mesh(new THREE.BoxGeometry(4, 0.55, 1.2), materials.hull)
  mooredHull.position.set(-24, waterLevel + 0.45, -28.4)
  group.add(mooredHull)
  return group
}

/**
 * 远景沙丘。
 *
 * 几何走 `egyptDuneModel.ts`（手法见那个文件顶部）。上一版是压扁的 `SphereGeometry`
 * 沉进地里 55%：完全对称所以没有风向、球面没有脊线所以没有剪影、整体一个纯色，
 * 从游戏镜头看是**沙地上的一块浅色污渍**而不是隆起。
 *
 * 仍然刻意保持低矮、并且全部摆在 112×96 地图之外：它们的任务是把河谷背后的地平线
 * 收住，再高就成了一堵逼近园区的沙墙，而不是距离感。
 *
 * **风向统一。** 同一片沙漠里的沙丘背风面朝同一个方向、各自只差一点点；朝向不一致
 * 会让整片背景看起来是随手撒的。这里统一朝西南偏西，与主光方向相配，好让背风面
 * 真的落在暗部。
 */
function createDistantDunes(groundY: number): THREE.Group {
  const group = register(new THREE.Group(), 'egypt-distant-dunes')
  group.name = '远景沙丘'
  const BASE_WIND = Math.PI * 0.78
  const ridges: Array<[x: number, z: number, width: number, height: number]> = [
    // Far horizon.
    [-62, -76, 46, 4.5],
    [-8, -82, 56, 5.5],
    [48, -74, 44, 4],
    [-104, 0, 30, 4],
    [104, 14, 32, 4.5],
    [-26, 86, 54, 4.5],
    [46, 90, 44, 4],
    // Mid distance, hugging the flanks of the playfield so the eye has
    // something between the park boundary and the horizon.
    [-76, -12, 20, 2.6],
    [-70, 26, 17, 2.2],
    [74, -6, 19, 2.4],
    [80, 34, 16, 2],
    [-20, 62, 26, 2.4],
    [30, 60, 22, 2.2],
  ]
  for (const [index, [x, z, width, height]] of ridges.entries()) {
    const geometry = createEgyptDuneGeometry(width * 0.5, width * 0.26, height, index * 1.7 + 0.4, {
      // 每座只在基准风向上下摆 ±0.13 弧度，够打破整齐又不至于各朝各的。
      windAngle: BASE_WIND + (((index * 37) % 11) / 11 - 0.5) * 0.26,
      elongation: 1.15,
    })
    // Dune UVs are authored in local world units. Add the placement offset so
    // the same ripple sample continues across the foot instead of restarting
    // once on every ridge.
    const uv = geometry.getAttribute('uv')
    for (let vertex = 0; vertex < uv.count; vertex += 1) {
      uv.setXY(vertex, uv.getX(vertex) + x / 18, uv.getY(vertex) + z / 18)
    }
    uv.needsUpdate = true
    const ridge = new THREE.Mesh(geometry, materials.sand)
    // **底环正好坐在地表**，不再往下沉——沉下去就有一条硬相交线，沙丘看着是嵌在
    // 沙地里的球缺；坐在地表上、最外环半径最大且高度为 0，它才是从沙地里长出来的。
    ridge.position.set(x, groundY, z)
    group.add(ridge)
  }
  return group
}

function createDesertScatter(groundY: number): THREE.Group {
  const group = register(new THREE.Group(), 'egypt-desert-scatter')
  group.name = '荒漠草灌碎石'
  const clusters = [
    [-72, 38],
    [-78, -9],
    [-65, 66],
    [70, 55],
    [78, 18],
    [68, -8],
    [-46, -64],
    [-18, -68],
    [35, -65],
    [62, -60],
    [-92, 16],
    [94, 2],
  ] as const
  const grassGeometry = new THREE.BufferGeometry()
  grassGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -0.22, 0, 0, 0.05, 1.15, 0.02, 0.16, 0, 0, 0, 0, -0.2, -0.08, 0.92, 0.08, 0, 0, 0.19, -0.15,
        0, -0.12, 0.2, 0.78, 0.12, 0.14, 0, 0.13,
      ],
      3,
    ),
  )
  grassGeometry.computeVertexNormals()
  const grass = new THREE.InstancedMesh(grassGeometry, materials.dryGrass, clusters.length * 3)
  const shrubs = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.55, 0),
    materials.desertShrub,
    clusters.length,
  )
  const stones = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(0.42, 0),
    materials.desertStone,
    clusters.length * 2,
  )
  const branches = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.055, 0.08, 1.8, 5),
    materials.deadWood,
    4,
  )
  const matrix = new THREE.Matrix4()
  const quaternion = new THREE.Quaternion()
  const euler = new THREE.Euler()
  clusters.forEach(([x, z], cluster) => {
    const scale = 0.75 + (cluster % 4) * 0.09
    for (let blade = 0; blade < 3; blade += 1) {
      quaternion.setFromEuler(euler.set(0, blade * 1.7 + cluster, (blade - 1) * 0.16))
      matrix.compose(
        new THREE.Vector3(x + (blade - 1) * 0.36, groundY + 0.48 * scale, z + (blade % 2) * 0.25),
        quaternion,
        new THREE.Vector3(scale, scale, scale),
      )
      grass.setMatrixAt(cluster * 3 + blade, matrix)
    }
    quaternion.identity()
    matrix.compose(
      new THREE.Vector3(x + 1.1, groundY + 0.3, z - 0.5),
      quaternion,
      new THREE.Vector3(scale, scale * 0.65, scale),
    )
    shrubs.setMatrixAt(cluster, matrix)
    for (let stone = 0; stone < 2; stone += 1) {
      quaternion.setFromEuler(euler.set(stone * 0.3, cluster * 0.8, stone * 0.18))
      matrix.compose(
        new THREE.Vector3(x - 0.8 + stone * 0.7, groundY + 0.17, z - 0.7 - stone * 0.25),
        quaternion,
        new THREE.Vector3(0.8 + stone * 0.35, 0.45, 0.65),
      )
      stones.setMatrixAt(cluster * 2 + stone, matrix)
    }
  })
  for (let index = 0; index < 4; index += 1) {
    const [x, z] = clusters[index * 3 + 1]!
    quaternion.setFromEuler(euler.set(Math.PI / 2, index * 0.7, 0.12))
    matrix.compose(
      new THREE.Vector3(x + 1.8, groundY + 0.12, z + 1.1),
      quaternion,
      new THREE.Vector3(1, 1, 1),
    )
    branches.setMatrixAt(index, matrix)
  }
  for (const mesh of [grass, shrubs, stones, branches]) {
    mesh.instanceMatrix.needsUpdate = true
    mesh.userData.skipShadow = true
    group.add(mesh)
  }
  return group
}

function createNileSurface(waterLevel: number): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(420, 12, 1, 8)
  geometry.rotateX(-Math.PI / 2)
  const position = geometry.getAttribute('position')
  const colors: number[] = []
  const deep = new THREE.Color(0x2d8fa8)
  const shallow = new THREE.Color(0x64bdba)
  const color = new THREE.Color()
  for (let index = 0; index < position.count; index += 1) {
    const edge = Math.min(1, Math.abs(position.getZ(index)) / 6)
    color.copy(deep).lerp(shallow, Math.pow(edge, 1.7) * 0.7)
    colors.push(color.r, color.g, color.b)
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  const surface = new THREE.Mesh(geometry, materials.river)
  surface.position.set(0, waterLevel + 0.275, -32)
  surface.receiveShadow = true
  surface.userData.waterSurface = true
  return surface
}

function createRiverPromenadeLighting(): THREE.Group {
  const group = register(new THREE.Group(), 'egypt-promenade-lighting')
  group.name = '尼罗河步道火把'
  // Torches used to stand at z = 12.5, out in the middle of the buildable sand
  // rather than on the riverside walk they are named for. They now line the
  // promenade paving at z = -25.5, alternating sides of the path.
  const positions: Array<readonly [number, number]> = []
  for (let x = -48; x <= 48; x += 8) positions.push([x, x % 16 === 0 ? -24.1 : -26.9])
  const poles = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.08, 0.12, 2.4, 6),
    materials.torchPole,
    positions.length,
  )
  const flames = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.22, 7, 5),
    materials.torchFlame,
    positions.length,
  )
  flames.userData.isLampBulb = true
  const identity = new THREE.Quaternion()
  const unitScale = new THREE.Vector3(1, 1, 1)
  positions.forEach(([x, z], index) => {
    poles.setMatrixAt(
      index,
      new THREE.Matrix4().compose(new THREE.Vector3(x, 1.2, z), identity, unitScale),
    )
    flames.setMatrixAt(
      index,
      new THREE.Matrix4().compose(new THREE.Vector3(x, 2.5, z), identity, unitScale),
    )
  })
  poles.instanceMatrix.needsUpdate = true
  flames.instanceMatrix.needsUpdate = true
  poles.userData.skipShadow = true
  flames.userData.skipShadow = true
  group.add(poles, flames)
  return group
}

interface MovingFelucca {
  root: THREE.Group
  speed: number
  phase: number
  baseZ: number
  floatY: number
}

function createFelucca(z: number, phase: number, waterLevel: number): MovingFelucca {
  const root = new THREE.Group()
  root.userData.watercraftKind = 'felucca'
  const hull = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.6, 1.3), materials.hull)
  hull.position.y = 0.32
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 4.4, 6), materials.torchPole)
  mast.position.y = 2.6
  const sailShape = new THREE.Shape()
  sailShape.moveTo(0, 0)
  sailShape.lineTo(-3.4, 3.4)
  sailShape.lineTo(0, 4.2)
  sailShape.closePath()
  const sail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape), materials.sail)
  sail.position.set(0.1, 0.6, 0)
  root.add(hull, mast, sail)
  root.position.set(0, waterLevel + 0.1, z)
  return { root, speed: 1.6, phase, baseZ: z, floatY: waterLevel + 0.1 }
}

/**
 * The feluccas used to sail at z ≈ 9 — the middle of the buildable sand, some
 * 40 units from the Nile — and floated at y ≈ 0, above the waterline. They now
 * track the river channel (z ∈ [-38, -26]) at the water's surface.
 */
function createNileWatercraft(waterLevel: number): { root: THREE.Group; craft: MovingFelucca[] } {
  const root = register(new THREE.Group(), 'nile-watercraft')
  root.name = '尼罗河费鲁卡帆船'
  const craft = [
    createFelucca(-29.4, 0, waterLevel),
    createFelucca(-34.6, 42, waterLevel),
    createFelucca(-31.8, 84, waterLevel),
  ]
  craft.forEach(({ root: boat }) => root.add(boat))
  return { root, craft }
}

function createEntrance(): THREE.Group {
  const group = register(new THREE.Group(), 'egypt-park-entrance')
  group.name = '绿洲入口广场'
  for (const x of [-4, 4]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(1.3, 6.5, 1.3), materials.gate)
    post.position.set(x, 3.25, 0)
    group.add(post)
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.1, 1.3), materials.gateGold)
  beam.position.y = 6.4
  const cap = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.5, 1.6), materials.gate)
  cap.position.y = 7.1
  group.add(beam, cap)
  group.position.set(28, 0.4, 44)
  return group
}

interface Caravan {
  group: THREE.Group
  speed: number
}

function createCamel(): THREE.Group {
  const camel = new THREE.Group()
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 0.85), materials.camelBody)
  body.position.y = 1.4
  const hump = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), materials.camelBody)
  hump.position.set(0, 2.0, 0)
  hump.scale.set(0.8, 1, 0.8)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 1.3, 6), materials.camelBody)
  neck.position.set(1.25, 2.0, 0)
  neck.rotation.z = -0.7
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.35, 0.35), materials.camelBody)
  head.position.set(1.85, 2.55, 0)
  camel.add(body, hump, neck, head)
  for (const [x, z] of [
    [-0.8, -0.35],
    [-0.8, 0.35],
    [0.8, -0.35],
    [0.8, 0.35],
  ] as const) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.3, 6), materials.camelBody)
    leg.position.set(x, 0.65, z)
    camel.add(leg)
  }
  return camel
}

function createCaravan(): { root: THREE.Group; caravan: Caravan[] } {
  const root = register(new THREE.Group(), 'egypt-camel-caravan')
  root.name = '骆驼商队'
  const caravan: Caravan[] = []
  for (let index = 0; index < 3; index += 1) {
    const group = createCamel()
    group.position.set(-50 + index * 14, 0, 11)
    root.add(group)
    caravan.push({ group, speed: 1.1 + index * 0.15 })
  }
  return { root, caravan }
}

export function createEgyptWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = 'Egypt Theme World'

  // Open desert well past the playfield, split around the river. All sand
  // surfaces share one material and world-scaled UVs, so the park edge no
  // longer reads as a differently coloured rectangular tray.
  // downstream of the water so the Nile itself runs on to both horizons rather
  // than stopping at the map edge. Their surface sits 2cm under the park plate
  // to avoid coplanar flicker with it and with the far bank.
  //
  // 边界按 [起点 z, 终点 z] 写，而不是"深度 + 中心"：这两块的**朝向河的那一端**必须
  // 和它盖住的地块错开（见 FAR_BANK_WATERLINE_Z），写成深度会把这个约束藏起来。
  const outerDesert = new THREE.Group()
  outerDesert.name = '外围沙漠'
  for (const [fromZ, toZ] of [
    // 近岸一侧：终点收在乐园场地（-26）与近岸绿边（-26.1）之间，两张立面都不共面
    // ——玩家把镜头转到河对岸往回看时，共面的就是这一对。缺的 10cm 在场地下面、
    // 近岸绿边底下，看不见。
    [214, -25.9],
    [-258, OUTER_DESERT_FAR_EDGE_Z],
  ] as const) {
    const centerZ = (fromZ + toZ) / 2
    const slab = createSandPlane(420, Math.abs(toZ - fromZ), 0, centerZ)
    slab.position.set(0, definition.environment.groundSurfaceY - 0.02, centerZ)
    slab.receiveShadow = true
    slab.userData.skipShadow = true
    outerDesert.add(slab)
  }

  const parkGround = createSandPlane(112, 78, 0, 13)
  parkGround.name = '绿洲乐园场地'
  parkGround.position.set(0, definition.environment.groundSurfaceY, 13)
  // The far bank is deepened from 10 to 20 units. Only the first 10 are inside
  // the grid's `background` cells; the rest is pure backdrop, and it is what
  // gives the village, temple and palm groves room to sit as a real landscape
  // instead of being crammed into a strip.
  const farBank = createSandPlane(
    112,
    FAR_BANK_NEAR_EDGE_Z - FAR_BANK_BACK_Z,
    0,
    (FAR_BANK_BACK_Z + FAR_BANK_NEAR_EDGE_Z) / 2,
  )
  farBank.name = '尼罗河对岸沙丘'
  farBank.position.set(
    0,
    definition.environment.groundSurfaceY,
    (FAR_BANK_BACK_Z + FAR_BANK_NEAR_EDGE_Z) / 2,
  )

  const waterLevel = definition.environment.waterLevel
  const river = register(new THREE.Group(), 'nile-river')
  river.name = '尼罗河水域'
  // The water spans far wider than the map: a Nile that stops at the map edge
  // reads as a pond, one that runs off both horizons reads as a river valley.
  river.add(createNileSurface(waterLevel))

  const promenade = register(new THREE.Group(), 'nile-promenade')
  promenade.name = '尼罗河步道'
  const path = new THREE.Mesh(new THREE.BoxGeometry(112, 0.25, 2.2), materials.promenade)
  path.position.set(0, definition.environment.groundSurfaceY + 0.1, -25.5)
  promenade.add(path)

  const pyramids = createPyramids(definition)

  const sphinx = createSphinx(definition)

  const vegetation = createOasisVegetation()
  const lighting = createRiverPromenadeLighting()
  const watercraft = createNileWatercraft(waterLevel)
  const entrance = createEntrance()
  const caravanRig = createCaravan()
  const balloonFlock = createEgyptBalloonFlock()
  register(balloonFlock.root, 'egypt-balloon-flock')

  const groundY = definition.environment.groundSurfaceY
  const greenBelt = createNileGreenBelt(groundY)
  const papyrus = createPapyrusBeds(groundY)
  const westVillage = createVillageCluster(
    definition,
    'nubian-village-west',
    '努比亚河西村落',
    WEST_VILLAGE_HOUSES,
  )
  const eastVillage = createVillageCluster(
    definition,
    'nubian-village-east',
    '努比亚河东村落',
    EAST_VILLAGE_HOUSES,
  )
  const temple = createRiverTemple(definition)
  const quay = createRiverQuay(groundY, waterLevel)
  const dunes = createDistantDunes(groundY)
  const desertScatter = createDesertScatter(groundY)

  // Lotus drifts on the still water near both banks and on the sacred pool.
  const lotusSpots: Array<[number, number]> = []
  for (let x = -50; x <= 50; x += 6.5) {
    lotusSpots.push([x, -27.6 - ((x * 5) % 3) * 0.4], [x + 3, -36.4 + ((x * 7) % 3) * 0.4])
  }
  river.add(createLotusRafts(lotusSpots, waterLevel))

  // Oasis waters: a sacred pool tucked into the pyramid precinct, plus lagoons
  // along the two map edges the player cannot build on.
  // 三片绿洲的父节点。它自己不再直接持有几何——渠、莲叶、环池棕榈都随各自的池子
  // 进了地标组；留着这一层是为了 `egypt-oasis-waters` 这个场景元素仍然指代"全部绿洲
  // 水域"，而不是变成一个空壳。
  const oases = register(new THREE.Group(), 'egypt-oasis-waters')
  oases.name = '绿洲水源'
  // 三片绿洲全部各自成地标。圣池起初被留在共享组里，理由是"引水渠把它拴在圣域上"
  // ——但那只说明渠该跟着池子走，不说明池子不能动；现在渠随池入组，长度按池子的
  // 世界坐标现算（见 `createOasisLandmark`）。
  const sacredOasis = createOasisLandmark(
    definition,
    'egypt-sacred-oasis',
    '圣域绿洲',
    4.6,
    3.6,
    groundY,
    [
      [0, 0],
      [1.6, 1.4],
      [-1.6, -1.2],
    ],
    // 尼罗河近岸浅滩的 z，渠要一直引到这里。
    -27.2,
  )
  const westOasis = createOasisLandmark(
    definition,
    'egypt-oasis-west',
    '西侧绿洲',
    3,
    9.5,
    groundY,
    [
      [0, -4],
      [0, 3],
    ],
  )
  const eastOasis = createOasisLandmark(
    definition,
    'egypt-oasis-east',
    '东侧绿洲',
    3,
    8.5,
    groundY,
    [
      [0, -3],
      [0, 3.5],
    ],
  )

  oases.add(sacredOasis, westOasis, eastOasis)

  const palmField = createPalmField(NILE_GROVE_PLANTS, groundY)

  // Irrigation channel drawing the Nile down into the sacred pool: the detail
  // that explains why there is green in the middle of a desert, and it stays
  // wholly inside the pyramid precinct's protected cells.

  root.add(
    outerDesert,
    parkGround,
    farBank,
    dunes,
    desertScatter,
    greenBelt,
    river,
    papyrus,
    promenade,
    quay,
    oases,
    pyramids,
    sphinx,
    westVillage,
    eastVillage,
    temple,
    vegetation,
    palmField,
    lighting,
    watercraft.root,
    entrance,
    caravanRig.root,
    balloonFlock.root,
  )
  enableShadows(root)

  // Sand does not turn orange with the calendar. Leave seasonal tinting to
  // foliage and farmland so its pale base remains stable in every season.
  const seasonalMaterials: readonly THREE.MeshStandardMaterial[] = [
    materials.palmFrond,
    materials.fertile,
    materials.farmland,
  ]

  return {
    root,
    seasonalMaterials,
    update(elapsedGameSeconds) {
      const swell = Math.sin(elapsedGameSeconds * 0.5) * 0.05
      materials.oasisWater.opacity = 0.84 - swell
      for (const [index, boat] of watercraft.craft.entries()) {
        boat.root.position.x =
          THREE.MathUtils.euclideanModulo(elapsedGameSeconds * boat.speed + boat.phase, 122) - 61
        boat.root.position.z = boat.baseZ + Math.sin(elapsedGameSeconds * 0.3 + index) * 0.2
        boat.root.position.y = boat.floatY + Math.sin(elapsedGameSeconds * 0.9 + index) * 0.03
      }
      for (const [index, camel] of caravanRig.caravan.entries()) {
        camel.group.position.x =
          THREE.MathUtils.euclideanModulo(elapsedGameSeconds * camel.speed + index * 14 + 56, 112) -
          56
        camel.group.position.y = Math.abs(Math.sin(elapsedGameSeconds * camel.speed * 1.6)) * 0.06
      }
      balloonFlock.update(elapsedGameSeconds)
    },
    dispose() {
      root.removeFromParent()
      root.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose()
          if (!Object.values(materials).includes(child.material as never)) {
            const childMaterials = Array.isArray(child.material) ? child.material : [child.material]
            childMaterials.forEach((material) => material.dispose())
          }
        }
      })
      Object.values(materials).forEach((material) => material.dispose())
    },
  }
}
