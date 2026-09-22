/* global console */
/**
 * 崖岛要塞：把 Blender 导出的网格 JSON 转成运行时加载的 .glb。
 *
 * 形体已定稿，Blender 不再是构建输入——`art/cliff-fortress/source-mesh/cliffFortressMesh.json`
 * 就是事实来源。本脚本做两件事：
 *   1. 剥离将改由代码程序化生成的分组（植被 / 崖顶岩盘 / 村落）。
 *   2. 把剩余网格写成 glb（位置 float32 或 int16 量化、法线 int8、顶点色 uint8），
 *      输出到 `public/models/`，从而彻底移出 JS 包。
 *
 * 顶点不做额外焊接：现有导出已按 (位置, 法线, 顶点色) 去重，剩下的 2.11 顶点/三角比
 * 来自低多边形的平直着色面——按角度合并法线会改变受光，属于视觉退化，不在瘦身范围内。
 *
 * 用法：node scripts/build-cliff-fortress-glb.mjs [--float32]
 */
import { Buffer } from 'node:buffer'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const ROOT = path.resolve(import.meta.dirname, '..')
const SOURCE = path.join(ROOT, 'art/cliff-fortress/source-mesh/cliffFortressMesh.json')
const TARGET = path.join(ROOT, 'public/models/cliff-fortress.glb')

/** 改由代码生成，不再走 Blender 网格。见 `docs/planning/崖岛要塞-场景建设方案.md` 阶段 2。 */
const PROCEDURAL_GROUPS = new Set(['cliff-planting', 'cliff-shelves', 'cliff-village'])

const quantizePositions = !process.argv.includes('--float32')

const asset = JSON.parse(fs.readFileSync(SOURCE, 'utf8'))
const batches = asset.batches.filter((b) => !PROCEDURAL_GROUPS.has(b.group))
if (batches.length === 0) throw new Error('No batches left after filtering')

// 全局量化包围盒：各分组坐标已相对各自原点，但共用一个盒子精度仍绰绰有余
// （约 214 单位 / 65536 ≈ 0.0033），且完全相同的顶点量化后依然相同，不会裂缝。
const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }
for (const b of batches) {
  for (let i = 0; i < b.positions.length; i += 3) {
    for (let c = 0; c < 3; c++) {
      const v = b.positions[i + c]
      if (v < bounds.min[c]) bounds.min[c] = v
      if (v > bounds.max[c]) bounds.max[c] = v
    }
  }
}
// 对称化成单一 scale，避免非均匀缩放影响法线。
const extent = Math.max(...bounds.max.map((v, c) => Math.max(Math.abs(v), Math.abs(bounds.min[c]))))
const scale = extent / 32767

const chunks = []
let offset = 0
/** 追加一段 buffer，按 glTF 要求 4 字节对齐。 */
function addView(typedArray, target) {
  const bytes = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength)
  const byteOffset = offset
  chunks.push(bytes)
  offset += bytes.length
  const pad = (4 - (offset % 4)) % 4
  if (pad) {
    chunks.push(Buffer.alloc(pad))
    offset += pad
  }
  return { buffer: 0, byteOffset, byteLength: bytes.length, ...(target ? { target } : {}) }
}

const bufferViews = []
const accessors = []
const meshes = []
const nodes = []

/**
 * 量化会把海岸拟合留下的极窄三角压成零面积（原 Blender 导出脚本也挡过同一件事）。
 * 零面积面不渲染任何像素，但会让"面法线非退化"的校验失败，这里在量化后的坐标上重新判定
 * 并丢掉，然后压掉不再被引用的顶点。
 */
function dropDegenerateFaces(quantized, indices) {
  const kept = []
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]]
    const u = [0, 1, 2].map((k) => quantized[b * 3 + k] - quantized[a * 3 + k])
    const v = [0, 1, 2].map((k) => quantized[c * 3 + k] - quantized[a * 3 + k])
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    if (cross[0] ** 2 + cross[1] ** 2 + cross[2] ** 2 > 0) kept.push(a, b, c)
  }
  const remap = new Map()
  const order = []
  for (const index of kept) {
    if (!remap.has(index)) {
      remap.set(index, order.length)
      order.push(index)
    }
  }
  return {
    indices: kept.map((i) => remap.get(i)),
    order,
    dropped: (indices.length - kept.length) / 3,
  }
}

let droppedFaces = 0
let totalVerts = 0
let totalTris = 0
for (let batch of batches) {
  // 先按最终精度量化，再判退化，最后压顶点——顺序反了就会留下零面积面。
  const quantized = new Int32Array(batch.positions.length)
  for (let i = 0; i < quantized.length; i++)
    quantized[i] = quantizePositions
      ? Math.round(batch.positions[i] / scale)
      : batch.positions[i] * 1e5
  const compacted = dropDegenerateFaces(quantized, batch.indices)
  droppedFaces += compacted.dropped
  const pick = (source) =>
    compacted.order.flatMap((i) => [source[i * 3], source[i * 3 + 1], source[i * 3 + 2]])
  batch = {
    ...batch,
    positions: pick(batch.positions),
    normals: pick(batch.normals),
    colors: pick(batch.colors),
    indices: compacted.indices,
  }
  const count = batch.positions.length / 3

  let positionAccessor
  if (quantizePositions) {
    const data = new Int16Array(count * 3)
    for (let i = 0; i < data.length; i++) data[i] = Math.round(batch.positions[i] / scale)
    bufferViews.push(addView(data, 34962))
    positionAccessor = {
      bufferView: bufferViews.length - 1,
      componentType: 5122, // SHORT
      count,
      type: 'VEC3',
      // 包围盒必须是量化后的值；解量化由节点 scale 承担。
      min: [0, 1, 2].map((c) => {
        let m = Infinity
        for (let i = c; i < data.length; i += 3) m = Math.min(m, data[i])
        return m
      }),
      max: [0, 1, 2].map((c) => {
        let m = -Infinity
        for (let i = c; i < data.length; i += 3) m = Math.max(m, data[i])
        return m
      }),
    }
  } else {
    const data = new Float32Array(batch.positions)
    bufferViews.push(addView(data, 34962))
    positionAccessor = {
      bufferView: bufferViews.length - 1,
      componentType: 5126, // FLOAT
      count,
      type: 'VEC3',
      min: [0, 1, 2].map((c) => {
        let m = Infinity
        for (let i = c; i < data.length; i += 3) m = Math.min(m, data[i])
        return m
      }),
      max: [0, 1, 2].map((c) => {
        let m = -Infinity
        for (let i = c; i < data.length; i += 3) m = Math.max(m, data[i])
        return m
      }),
    }
  }
  accessors.push(positionAccessor)
  const POSITION = accessors.length - 1

  // 法线 int8 归一化：精度约 0.008，对平直着色的低多边形面足够。
  const normalData = new Int8Array(count * 3)
  for (let i = 0; i < normalData.length; i++)
    normalData[i] = Math.max(-127, Math.min(127, Math.round(batch.normals[i] * 127)))
  bufferViews.push(addView(normalData, 34962))
  accessors.push({
    bufferView: bufferViews.length - 1,
    componentType: 5120, // BYTE
    normalized: true,
    count,
    type: 'VEC3',
  })
  const NORMAL = accessors.length - 1

  // 顶点色 uint8 归一化——就是 8 位色，肉眼无差；运行时会核对数值还原。
  const colorData = new Uint8Array(count * 3)
  for (let i = 0; i < colorData.length; i++)
    colorData[i] = Math.max(0, Math.min(255, Math.round(batch.colors[i] * 255)))
  bufferViews.push(addView(colorData, 34962))
  accessors.push({
    bufferView: bufferViews.length - 1,
    componentType: 5121, // UNSIGNED_BYTE
    normalized: true,
    count,
    type: 'VEC3',
  })
  const COLOR_0 = accessors.length - 1

  if (count > 65535) throw new Error(`Batch ${batch.group}/${batch.material} needs uint32 indices`)
  const indexData = new Uint16Array(batch.indices)
  bufferViews.push(addView(indexData, 34963))
  accessors.push({
    bufferView: bufferViews.length - 1,
    componentType: 5123, // UNSIGNED_SHORT
    count: indexData.length,
    type: 'SCALAR',
  })
  const indices = accessors.length - 1

  totalVerts += count
  totalTris += indexData.length / 3
  meshes.push({
    name: `${batch.group}/${batch.material}`,
    primitives: [{ attributes: { POSITION, NORMAL, COLOR_0 }, indices, mode: 4 }],
  })
  nodes.push({
    name: `${batch.group}/${batch.material}`,
    mesh: meshes.length - 1,
    // 分组与材质名走 extras，GLTFLoader 会原样放进 object.userData。
    extras: { group: batch.group, material: batch.material },
    ...(quantizePositions ? { scale: [scale, scale, scale] } : {}),
  })
}

const binary = Buffer.concat(chunks)
const gltf = {
  asset: { version: '2.0', generator: 'build-cliff-fortress-glb' },
  extensionsUsed: quantizePositions ? ['KHR_mesh_quantization'] : undefined,
  extensionsRequired: quantizePositions ? ['KHR_mesh_quantization'] : undefined,
  scene: 0,
  scenes: [{ nodes: nodes.map((_, i) => i) }],
  nodes,
  meshes,
  accessors,
  bufferViews,
  buffers: [{ byteLength: binary.length }],
}

const jsonChunk = Buffer.from(JSON.stringify(gltf), 'utf8')
const jsonPad = (4 - (jsonChunk.length % 4)) % 4
const jsonPadded = Buffer.concat([jsonChunk, Buffer.alloc(jsonPad, 0x20)])

const header = Buffer.alloc(12)
header.write('glTF', 0, 'ascii')
header.writeUInt32LE(2, 4)
header.writeUInt32LE(12 + 8 + jsonPadded.length + 8 + binary.length, 8)

const jsonHeader = Buffer.alloc(8)
jsonHeader.writeUInt32LE(jsonPadded.length, 0)
jsonHeader.writeUInt32LE(0x4e4f534a, 4) // 'JSON'

const binHeader = Buffer.alloc(8)
binHeader.writeUInt32LE(binary.length, 0)
binHeader.writeUInt32LE(0x004e4942, 4) // 'BIN'

fs.mkdirSync(path.dirname(TARGET), { recursive: true })
fs.writeFileSync(TARGET, Buffer.concat([header, jsonHeader, jsonPadded, binHeader, binary]))

console.log({
  source: `${(fs.statSync(SOURCE).size / 1048576).toFixed(2)} MB`,
  target: `${(fs.statSync(TARGET).size / 1048576).toFixed(2)} MB`,
  positions: quantizePositions ? 'int16 quantized' : 'float32',
  batches: meshes.length,
  verts: totalVerts,
  tris: totalTris,
  degenerateFacesDropped: droppedFaces,
  proceduralGroupsRemoved: [...PROCEDURAL_GROUPS],
})
