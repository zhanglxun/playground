/**
 * 离线烘焙（只在制作时运行）：渔村用的一批 Polyfork GLB → `village.json`。
 * 用法：node bakeVillage.mjs <存放 <id>.glb 的目录>；流程见 docs/design/specs/Polyfork资产复用指南.md。
 *
 * 每个顶点除了位置和调色板序号，还可以带一个"另一姿态"的位移：运行时在两个姿态之间来回插值，
 * 人在补网、海龟在划水、衣服在飘，都不需要骨骼，也不多一次绘制。
 */
import fs from 'node:fs'
import process from 'node:process'
import console from 'node:console'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { fileURLToPath, URL } from 'node:url'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const folder = fileURLToPath(new URL('./', import.meta.url))
const input = process.argv[2]
const v = (...p) => new THREE.Vector3(...p)

/** 把一节骨头（到子关节的方向）转到世界方向 `to`。 */
function aim(bones, name, child, to) {
  const bone = bones.get(name),
    end = bones.get(child)
  bone.parent.updateWorldMatrix(true, true)
  const from = end.getWorldPosition(v()).sub(bone.getWorldPosition(v())).normalize()
  const turn = new THREE.Quaternion().setFromUnitVectors(from, to.clone().normalize())
  const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion())
  bone.quaternion.premultiply(parent).premultiply(turn).premultiply(parent.clone().invert())
  bone.updateWorldMatrix(false, true)
}
const arms = (b, left, right) => {
  aim(b, 'LeftArm', 'LeftForeArm', left[0])
  aim(b, 'LeftForeArm', 'LeftHand', left[1])
  aim(b, 'RightArm', 'RightForeArm', right[0])
  aim(b, 'RightForeArm', 'RightHand', right[1])
}
const legs = (b, thigh, shin) => {
  for (const [side, x] of [
    ['Left', 1],
    ['Right', -1],
  ]) {
    aim(b, `${side}UpLeg`, `${side}Leg`, v(x * thigh[0], thigh[1], thigh[2]))
    aim(b, `${side}Leg`, `${side}Foot`, v(x * shin[0], shin[1], shin[2]))
  }
}
const stand = (b) => legs(b, [0.12, -1, 0.05], [0.05, -1, -0.04])
const down = v(0.18, -1, 0.05)
const downR = v(-0.18, -1, 0.05)

/** 坐着补网 / 抡锤修船 / 撒食喂鸥 / 站着放线：都从各自的待机姿态摆出来。 */
const POSES = {
  mend: (b, k) => {
    legs(b, [0.16, -0.12, 1], [0.03, -1, 0.12])
    arms(
      b,
      [v(0.3, -0.75, 0.55), v(-0.35, 0.1 + k * 0.45, 0.9)],
      [v(-0.3, -0.75, 0.5 - k * 0.3), v(0.4, 0.3 - k * 0.35, 0.8)],
    )
  },
  hammer: (b, k) => {
    legs(b, [0.2, -1, 0.12], [0.06, -1, -0.1])
    arms(
      b,
      [v(0.3, -0.6, 0.7), v(-0.2, -0.1, 1)],
      [v(-0.3, -0.5 + k * 1.1, 0.8), v(0.1, -0.35 + k * 1.3, 0.9 - k * 0.3)],
    )
  },
  feed: (b, k) => {
    stand(b)
    arms(
      b,
      [v(0.25, -0.9, 0.35), v(-0.3, 0, 1)],
      [v(-0.5, -0.3 + k * 0.3, 0.8), v(-0.3 - k * 0.5, 0.5 - k * 0.6, 0.8)],
    )
  },
  line: (b, k) => {
    stand(b)
    arms(b, [down, v(0.05, -1, 0.15)], [downR, v(-0.05, -0.1 + k * 0.35, 1)])
  },
  // 泡汤：两臂搭在池沿上，偶尔抬手抹一把脸。
  soak: (b, k) => {
    arms(
      b,
      [v(1, 0.05, -0.25), v(1, -0.05, 0.25)],
      [v(-1, 0.05 - k * 0.5, -0.25 + k * 0.9), v(-1 + k * 1.3, -0.05 + k * 0.9, 0.25 + k * 0.5)],
    )
  },
  // 守塔人手搭凉棚看海；孩子跪着拍沙堡；火堆边坐着的人伸手烤火。
  lookout: (b, k) => {
    stand(b)
    arms(
      b,
      [v(0.35, -1, -0.15), v(-0.1, -1, -0.1)],
      [v(-0.75, 0.05 + k * 0.12, 0.65), v(0.75, 0.75, 0.3)],
    )
  },
  dig: (b, k) => {
    legs(b, [0.14, -1, 0.35], [0.02, -0.12, -1])
    arms(
      b,
      [v(0.2, -0.7, 0.7), v(-0.15, -0.5 + k * 0.5, 0.9)],
      [v(-0.2, -0.7 + k * 0.4, 0.7), v(0.15, -0.6 + k * 0.7, 0.9)],
    )
  },
  warm: (b, k) => {
    legs(b, [0.16, -0.1, 1], [0.03, -1, 0.1])
    arms(
      b,
      [v(0.2, -0.8, 0.5), v(-0.1, 0.05 + k * 0.2, 1)],
      [v(-0.2, -0.8, 0.5), v(0.1, 0.15 - k * 0.2, 1)],
    )
  },
}

const recipes = [
  ['shack', 'fisherman-shack-ea9b2b', 'Fisherman Shack'],
  ['hut', 'beach-hut-fc7649', 'Beach Hut'],
  ['plate', 'plate-cottage-9b52be', 'Plate Cottage'],
  ['thatch', 'thatched-cottage-0e63f5', 'Thatched Cottage'],
  ['porch', 'porch-front-cottage-620c29', 'Porch-Front Cottage'],
  ['stall', 'seafood-market-stall-de1fa1', 'Seafood Market Stall'],
  ['trawler', 'small-fishing-boat-4ac0e3', 'Small Fishing Boat'],
  ['rowing', 'painted-rowing-boat-ca5c1a', 'Painted Rowing Boat'],
  ['rowboat', 'wooden-rowboat-916981', 'Wooden Rowboat'],
  ['netRack', 'drying-net-rack-93ec3b', 'Drying Net Rack', { swing: ['net-mesh', 1.5] }],
  ['netHeap', 'fishing-net-heap-d0ce10', 'Fishing Net Heap'],
  ['crate', 'fish-crate-3c3f7b', 'Fish Crate'],
  ['pots', 'lobster-pot-stack-d870f0', 'Lobster Pot Stack'],
  ['octopus', 'octopus-drying-line-750d63', 'Octopus Drying Line', { swing: ['octopus', 1.6] }],
  ['washing', 'washing-line-06b44e', 'Washing Line', { swing: ['cloth', 2.2] }],
  ['barrel', 'wooden-barrel-ab50ca', 'Wooden Barrel'],
  ['lantern', 'dock-lantern-post-5e58a4', 'Dock Lantern Post'],
  ['wrack', 'seaweed-drift-line-6566c3', 'Seaweed Drift Line'],
  ['driftwood', 'driftwood-log-90340b', 'Driftwood Log'],
  ['tableCoral', 'table-coral-193fa6', 'Table Coral'],
  ['staghorn', 'staghorn-coral-422d23', 'Staghorn Coral'],
  ['pillarCoral', 'pillar-coral-b6deba', 'Pillar Coral'],
  ['mender', 'net-mending-fisherman-61e18f', 'Net-Mending Fisherman', { pose: 'mend' }],
  ['carpenter', 'net-mending-fisherman-61e18f', 'Net-Mending Fisherman', { pose: 'hammer' }],
  ['feeder', 'hanga-roa-fisherman-e56812', 'Hanga Roa Fisherman', { pose: 'feed' }],
  ['liner', 'hanga-roa-fisherman-e56812', 'Hanga Roa Fisherman', { pose: 'line' }],
  ['gull', 'herring-gull-base', 'Herring Gull', { clip: ['Idle', 0.2, 2.6] }],
  ['turtle', 'sea-turtle-base', 'Sea Turtle', { clip: ['Swim', 0.35, 1.75] }],
  // —— 树 ——
  ['oak', 'broadleaf-oak-997c22', 'Broadleaf Oak'],
  ['shade', 'broad-canopy-shade-tree-e7c4a2', 'Broad Canopy Shade Tree'],
  ['pine', 'tall-pine-tree-ab4108', 'Tall Pine Tree'],
  ['treeFern', 'tree-fern-78320e', 'Tree Fern'],
  // —— 林间温泉 ——
  ['bathhouse', 'bathhouse-4ac41a', 'Bathhouse'],
  ['andon', 'andon-floor-lantern-b1b7ea', 'Andon Floor Lantern'],
  ['umbrella', 'bangasa-paper-umbrella-402f7b', 'Bangasa Paper Umbrella'],
  ['bucket', 'wooden-teoke-bucket-e65f35', 'Wooden Teoke Bucket'],
  ['teaBench', 'teahouse-bench-6b34e1', 'Teahouse Bench'],
  ['stoneSteps', 'mossy-stone-steps-1beb4d', 'Mossy Stone Steps'],
  ['bambooFence', 'takegaki-bamboo-fence-c6718b', 'Takegaki Bamboo Fence'],
  ['basin', 'tsukubai-stone-basin-677586', 'Tsukubai Stone Basin'],
  [
    'bather',
    'swimmer-in-a-wetsuit-9fca8f',
    'Swimmer in a Wetsuit',
    {
      pose: 'soak',
      cut: 1.05,
      skip: 'attach-righthand',
      // 潜水服换成米白的浴衫。
      repaint: { 0x383838: 0xf0e4cc, 0x202020: 0xe4d6bc, 0x282828: 0xf0e4cc, 0xc03828: 0x58a89c },
    },
  ],
  // —— 灯塔岬 ——
  ['keeper', 'groundskeeper-71be56', 'Groundskeeper', { pose: 'lookout' }],
  ['shed', 'backyard-garden-shed-38d79f', 'Backyard Garden Shed'],
  ['vegetables', 'vegetable-bed-tile-d66915', 'Vegetable Bed Tile'],
  ['beehive', 'beehive-2e70bf', 'Beehive'],
  ['signpost', 'trail-signpost-bd29a7', 'Trail Signpost'],
  ['firewood', 'firewood-stack-810f49', 'Firewood Stack'],
  ['railFence', 'split-rail-fence-run-87da39', 'Split Rail Fence Run'],
  // —— 沙滩 ——
  ['tent', 'camp-tent-3c5c89', 'Camp Tent'],
  [
    'campfire',
    'stone-ring-campfire-8a0c6f',
    'Stone Ring Campfire',
    { flicker: ['flame', 0.2], flame: 1.75 },
  ],
  ['logBench', 'split-log-bench-289780', 'Split Log Bench'],
  [
    'camper',
    'hiker-3d1a41',
    'Hiker',
    { pose: 'warm', ground: true, skip: 'attach-(righthand|back)' },
  ],
  ['hammock', 'hammock-on-posts-7d5c47', 'Hammock on Posts'],
  ['sandcastle', 'sandcastle-ddc562', 'Sandcastle'],
  ['kid', 'neighborhood-child-8cc5ac', 'Neighborhood Child', { pose: 'dig', ground: true }],
  ['dog', 'dog-base', 'Dog', { clip: ['Idle', 0.4, 2.4] }],
  ['parasol', 'beach-parasol-fd4530', 'Beach Parasol'],
  ['deckChair', 'striped-deck-chair-70b506', 'Striped Deck Chair'],
  ['board', 'rescue-and-paddle-board-79a2a0', 'Rescue and Paddle Board'],
  // —— 礁石与海 ——
  ['boulder', 'large-coastal-boulder-a2cab1', 'Large Coastal Boulder'],
  ['rockPool', 'rock-pool-937f01', 'Rock Pool'],
  ['crab', 'shore-crab-base', 'Shore Crab', { clip: ['Idle', 0.3, 2.9] }],
  ['starfish', 'blue-linckia-starfish-e07dd3', 'Blue Linckia Starfish'],
  ['reefRock', 'encrusted-reef-boulder-972d95', 'Encrusted Reef Boulder'],
  ['dolphin', 'dolphin-base', 'Dolphin', { clip: ['Swim', 0.05, 0.65] }],
]
/** 原文件哈希：上游改了模型就停下来重新看图，不悄悄换掉。 */
const LOCK = JSON.parse(fs.readFileSync(`${folder}village.lock.json`, 'utf8'))
const STEP = 1000 // 毫米精度

async function load(id) {
  const bytes = fs.readFileSync(`${input}/${id}.glb`)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  if (LOCK[id] !== sha256) throw new Error(`Source changed: ${id}: ${sha256}`)
  const gltf = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  )
  return { gltf, sha256 }
}

/** 某个姿态下全部三角的世界坐标；`meshes` 顺序固定，两次采样可以逐顶点相减。 */
function sample(gltf, options, k) {
  const { scene, animations } = gltf
  const clip = options.clip
    ? animations.find((a) => a.name === options.clip[0])
    : options.pose
      ? animations.find((a) => a.name === 'Idle')
      : undefined
  if (clip) {
    const mixer = new THREE.AnimationMixer(scene)
    mixer.clipAction(clip).play()
    mixer.setTime(options.clip ? options.clip[1 + k] : 0)
  }
  scene.updateMatrixWorld(true)
  if (options.pose) {
    const bones = new Map()
    scene.traverse((o) => o.isBone && bones.set(o.name, o))
    POSES[options.pose](bones, k)
    scene.updateMatrixWorld(true)
  }
  const points = [],
    colours = []
  scene.traverse((o) => {
    if (!o.isMesh || (options.skip && new RegExp(options.skip).test(o.name))) return
    if (o.isSkinnedMesh) o.skeleton.update()
    const p = o.geometry.getAttribute('position'),
      c = o.geometry.getAttribute('color'),
      index = o.geometry.index
    const count = index ? index.count : p.count
    const point = v()
    for (let i = 0; i < count; i++) {
      const j = index ? index.getX(i) : i
      point.fromBufferAttribute(p, j)
      if (o.isSkinnedMesh) o.applyBoneTransform(j, point)
      point.applyMatrix4(o.matrixWorld)
      if (k && options.swing && o.name.startsWith(options.swing[0])) {
        const hang = Math.max(0, options.swing[1] - point.y)
        point.z += hang * 0.3
        point.x += Math.sin(point.x * 3 + point.y) * hang * 0.06
      }
      if (options.flame && o.name.startsWith('flame')) {
        point.x *= options.flame
        point.z *= options.flame
        point.y *= options.flame
      }
      if (k && options.flicker && o.name.startsWith(options.flicker[0])) {
        const up = Math.max(0, point.y - options.flicker[1])
        point.x += Math.sin(point.y * 9 + o.id) * up * 0.35
        point.y += up * 0.22
      }
      points.push(point.x, point.y, point.z)
      if (!k) colours.push(c ? new THREE.Color().fromBufferAttribute(c, j).getHex() : 0xffffff)
    }
  })
  return { points, colours }
}

const b64 = (array) =>
  Buffer.from(array.buffer, array.byteOffset, array.byteLength).toString('base64')
const models = {}
for (const [name, id, title, options = {}] of recipes) {
  const { gltf, sha256 } = await load(id)
  const rest = sample(gltf, options, 0)
  const moves = options.pose || options.clip || options.swing
  const other = moves ? sample(gltf, options, 1).points : rest.points
  if (options.ground) {
    let low = Infinity
    for (let i = 1; i < rest.points.length; i += 3) low = Math.min(low, rest.points[i])
    for (const points of [rest.points, other])
      for (let i = 1; i < points.length; i += 3) points[i] -= low
  }
  // 泡在水里的部分看不见：整个低于水面的三角直接去掉。
  const kept = (i) => {
    const t = Math.floor(i / 3) * 9
    return !options.cut || [1, 4, 7].some((k) => rest.points[t + k] > options.cut)
  }
  const palette = [],
    lookup = new Map(),
    position = [],
    delta = [],
    colour = [],
    index = []
  rest.colours.forEach((hex, i) => {
    if (!kept(i)) return
    // 相近的木纹、布纹色并成一档：肉眼看不出，顶点能合掉一大半。
    const own = hex & 0xf8f8f8
    const soft = options.repaint?.[own] ?? own
    let tone = palette.indexOf(soft)
    if (tone < 0) tone = palette.push(soft) - 1
    const a = [0, 1, 2].map((n) => Math.round(rest.points[i * 3 + n] * STEP)),
      d = [0, 1, 2].map((n) => Math.round((other[i * 3 + n] - rest.points[i * 3 + n]) * STEP))
    const key = `${a}:${d}:${tone}`
    if (!lookup.has(key)) {
      lookup.set(key, colour.length)
      position.push(...a)
      delta.push(...d)
      colour.push(tone)
    }
    index.push(lookup.get(key))
  })
  if (palette.length > 255 || colour.length > 65535) throw new Error(`${name} 超出编码范围`)
  models[name] = {
    credit: `${title} by Polyfork (https://polyfork.dev/asset/${id}), CC BY 4.0; modified for Playground`,
    sha256,
    triangles: index.length / 3,
    palette,
    position: b64(new Int16Array(position)),
    ...(moves ? { delta: b64(new Int16Array(delta)) } : {}),
    colour: b64(new Uint8Array(colour)),
    index: b64(new Uint16Array(index)),
  }
  console.info(name, index.length / 3, colour.length, palette.length)
}
fs.writeFileSync(
  `${folder}village.json`,
  JSON.stringify(
    {
      license: 'CC-BY-4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      modifications:
        'node matrices and poses baked; vertices quantised to 1 mm; near-identical colours merged; a second pose stored as per-vertex offsets',
      step: STEP,
      models,
    },
    null,
    1,
  ) + '\n',
)
