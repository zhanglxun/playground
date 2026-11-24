/**
 * 悉尼港湾套件（Polyfork coast-and-boardwalk）离线烘焙工具。
 * 仅用于离线资产转换；运行时只读取生成的本地 JSON，不引入 GLTFLoader 或网络请求。
 * 规范与署名登记见 docs/design/specs/Polyfork资产复用指南.md。
 */
import fs from 'node:fs'
import process from 'node:process'
import console from 'node:console'
import { createHash } from 'node:crypto'
import { fileURLToPath, URL } from 'node:url'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const folder = fileURLToPath(new URL('./', import.meta.url))

/** 统一等比缩放系数：游客头顶高度 1.34 / 现实身高 1.70 ≈ 0.788，取 0.80 同时对齐 streetKit 3.20 跨度。 */
const SYDNEY_HARBOUR_SCALE = 0.8

const recipes = [
  {
    output: 'harbour-master-hut',
    id: 'harbour-master-s-hut-226f34',
    title: "Harbour Master's Hut",
    sha256: '49acefdb71c60faaa48554c342ba7a7559d102055170f9f50ddcd59cf141bfa1',
    originY: 0,
    scale: SYDNEY_HARBOUR_SCALE,
    budgetTriangles: 1800,
    modifications:
      '离线烘焙节点世界矩阵，等比缩放至 0.8 倍适配本项目游客与网格尺度，底面对齐 y=0；按材质合并屋体、门、旗帜与救生圈，并按源资产 night 定义拆分门旁壁灯与瞭望窗夜间发光面，未做减面以保留完整轮廓与细节。',
    nightZones: [
      { key: 'nightLit', albedo: 0xedd68f, emissive: 0xffd9a0, intensity: 0.8 },
      { key: 'nightGlass', albedo: 0x474540, emissive: 0xffd9a0, intensity: 0.4 },
    ],
  },
  {
    output: 'promenade-shelter',
    id: 'promenade-shelter-788f46',
    title: 'Promenade Shelter',
    sha256: '02e94a886a82e832f4a41d7a3bb01395c372d5748271206bda583c4bcccd8d0e',
    originY: 0,
    scale: SYDNEY_HARBOUR_SCALE,
    budgetTriangles: 1600,
    modifications:
      '离线烘焙节点世界矩阵，等比缩放至 0.8 倍适配本项目游客与网格尺度，底面对齐 y=0；保留半透明玻璃面板独立材质，拆分顶棚条形灯夜间发光面，未做减面以保留完整结构细节。',
    nightZones: [{ key: 'nightLit', albedo: 0xf8f6f0, emissive: 0xffd9a0, intensity: 0.7 }],
  },
  {
    output: 'boardwalk-railing-run',
    id: 'boardwalk-railing-run-4851f1',
    title: 'Boardwalk Railing Run',
    sha256: 'f4efe5ba2fe596b203b00468fcf331e845af5ea729013df5efb567d804b28f23',
    originY: 1.2,
    scale: SYDNEY_HARBOUR_SCALE,
    budgetTriangles: 700,
    modifications:
      '离线烘焙节点世界矩阵，先将源木栈道偏移 origin_y=1.2 归零至 y=0，再等比缩放至 0.8 倍（单段长 3.20 对齐共用街景套件跨度）；将护栏本体与系绳按同材质合并为单网格，未做减面以保留完整细节。',
    nightZones: [],
  },
]

function packTriangles(triangles) {
  const vertices = []
  const colors = []
  const indices = []
  const palette = []
  const lookup = new Map()
  const faces = new Set()
  let removed = 0

  for (const tri of triangles) {
    const [p0, p1, p2] = tri.points
    const area = p1.clone().sub(p0).cross(p2.clone().sub(p0)).length()
    const xyz = tri.points.map((v) => v.toArray().map((n) => Math.round(n * 100000)))
    const key = xyz
      .map((v) => v.join(','))
      .sort()
      .join('|')
    if (area < 1e-7 || faces.has(key)) {
      removed++
      continue
    }
    faces.add(key)
    for (let k = 0; k < 3; k++) {
      const hex = tri.colors[k]
      let colorIndex = palette.indexOf(hex)
      if (colorIndex < 0) {
        colorIndex = palette.length
        palette.push(hex)
      }
      const vertexId = `${xyz[k].join(',')}:${colorIndex}`
      if (!lookup.has(vertexId)) {
        lookup.set(vertexId, colors.length)
        vertices.push(...xyz[k])
        colors.push(colorIndex)
      }
      indices.push(lookup.get(vertexId))
    }
  }

  return {
    vertices: vertices.join(' '),
    colors: colors.join(' '),
    indices: indices.join(' '),
    palette,
    triangles: indices.length / 3,
    removed,
  }
}

if (process.argv.length < 2 + recipes.length) {
  throw new Error(
    'Usage: node bake.mjs <harbour-master-s-hut.glb> <promenade-shelter.glb> <boardwalk-railing-run.glb>',
  )
}

for (const [index, recipe] of recipes.entries()) {
  const inputPath = process.argv[2 + index]
  const bytes = fs.readFileSync(inputPath)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  if (sha256 !== recipe.sha256) {
    throw new Error(`源文件哈希变更，请人工复核许可与几何：${recipe.id} -> ${sha256}`)
  }

  const { scene } = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  )
  scene.updateMatrixWorld(true)

  const transform = new THREE.Matrix4()
    .makeScale(recipe.scale, recipe.scale, recipe.scale)
    .multiply(new THREE.Matrix4().makeTranslation(0, -recipe.originY, 0))

  const buckets = new Map()
  const materialMeta = new Map()
  const pushTriangle = (bucketName, meta, points, hexColors) => {
    if (!buckets.has(bucketName)) {
      buckets.set(bucketName, [])
      materialMeta.set(bucketName, meta)
    }
    buckets.get(bucketName).push({ points, colors: hexColors })
  }

  let originalTriangles = 0
  const bounds = new THREE.Box3()

  scene.traverse((object) => {
    if (!object.isMesh) return
    const material = object.material
    const isGlass = Boolean(material?.transparent)
    const baseRoughness = typeof material?.roughness === 'number' ? material.roughness : 0.85
    const baseOpacity = typeof material?.opacity === 'number' ? material.opacity : 1

    const geometry = object.geometry.clone()
    geometry.applyMatrix4(object.matrixWorld).applyMatrix4(transform)
    const nonIndexed = geometry.index ? geometry.toNonIndexed() : geometry
    const position = nonIndexed.getAttribute('position')
    const color = nonIndexed.getAttribute('color')
    originalTriangles += position.count / 3

    for (let i = 0; i < position.count; i += 3) {
      const points = [0, 1, 2].map((k) => {
        const v = new THREE.Vector3().fromBufferAttribute(position, i + k)
        bounds.expandByPoint(v)
        return v
      })
      const hexColors = [0, 1, 2].map((k) =>
        color ? new THREE.Color().fromBufferAttribute(color, i + k).getHex() : 0xffffff,
      )

      if (isGlass) {
        pushTriangle(
          'glazing',
          { roughness: baseRoughness, transparent: true, opacity: baseOpacity },
          points,
          hexColors,
        )
        continue
      }

      const nightMatch = recipe.nightZones.find((zone) =>
        hexColors.every((hex) => hex === zone.albedo),
      )
      if (nightMatch) {
        pushTriangle(
          nightMatch.key,
          {
            roughness: 0.6,
            transparent: false,
            opacity: 1,
            emissive: nightMatch.emissive,
            emissiveIntensity: nightMatch.intensity,
          },
          points,
          hexColors,
        )
      } else {
        pushTriangle(
          'opaque',
          { roughness: baseRoughness, transparent: false, opacity: 1 },
          points,
          hexColors,
        )
      }
    }

    if (nonIndexed !== geometry) nonIndexed.dispose()
    geometry.dispose()
  })

  if (Math.abs(bounds.min.y) > 1e-4) {
    throw new Error(`${recipe.output} 底面未落在 y=0：min.y=${bounds.min.y}`)
  }

  const meshes = {}
  let finalTriangles = 0
  for (const [bucketName, triangles] of buckets.entries()) {
    const packed = packTriangles(triangles)
    finalTriangles += packed.triangles
    meshes[bucketName] = {
      ...packed,
      material: materialMeta.get(bucketName),
    }
  }

  if (finalTriangles > recipe.budgetTriangles) {
    throw new Error(
      `${recipe.output} 超出三角面预算：${finalTriangles} > ${recipe.budgetTriangles}`,
    )
  }

  const data = {
    source: recipe.id,
    author: 'Polyfork',
    sourcePage: `https://polyfork.dev/asset/${recipe.id}`,
    sourceUrl: `https://polyfork.dev/cdn/${recipe.id}.glb`,
    sha256,
    license: 'CC-BY-4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    credit: `${recipe.title} by Polyfork (https://polyfork.dev/asset/${recipe.id}), CC BY 4.0; modified for Playground`,
    modifications: recipe.modifications,
    originalTriangles,
    finalTriangles,
    scale: recipe.scale,
    meshes,
  }

  fs.writeFileSync(`${folder}${recipe.output}.json`, `${JSON.stringify(data, null, 2)}\n`)
  console.info(recipe.output, {
    originalTriangles,
    finalTriangles,
    budget: recipe.budgetTriangles,
    min: bounds.min.toArray().map((n) => Number(n.toFixed(4))),
    max: bounds.max.toArray().map((n) => Number(n.toFixed(4))),
    buckets: Object.fromEntries(
      Object.entries(meshes).map(([k, v]) => [k, { triangles: v.triangles, removed: v.removed }]),
    ),
  })
}
