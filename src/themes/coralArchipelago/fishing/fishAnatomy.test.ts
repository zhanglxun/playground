import { afterAll, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createFishBatch, type FishShape } from './fishModels'
import { LowPolyModelContext } from '../../shared/lowPolyModelContext'

/** aShape 的第 2 分量：0 身体 1 尾 2 背鳍 3 胸鳍；4 眼、6 牙/刺、7 触角/鳃等物种件。 */
const PART = { body: 0, tail: 1, dorsal: 2, pectoral: 3, eye: 4, tooth: 6, extra: 7 }

interface Anatomy {
  /** 长 / 宽 / 高 的比例约束（局部坐标：x 宽、y 高、z 体长）。 */
  aspect: (size: THREE.Vector3) => boolean
  aspectNote: string
  parts: number[]
}

/**
 * 每种新生物的形体护栏：限定"这是什么形状"，不限定细节，精修时可放宽但要写明理由。
 */
const ANATOMY: Partial<Record<FishShape, Anatomy>> = {
  yellowfin: {
    aspect: (s) => s.z > s.y * 1.5 && s.z > s.x * 1.8,
    aspectNote: '细长纺锤',
    parts: [PART.tail, PART.dorsal, PART.pectoral],
  },
  bluefin: {
    aspect: (s) => s.z > s.y * 1.5 && s.z > s.x * 1.8,
    aspectNote: '粗壮纺锤',
    parts: [PART.tail, PART.dorsal, PART.pectoral],
  },
  'blue-shark': {
    aspect: (s) => s.z > s.x * 1.5 && s.z > s.y * 1.8,
    aspectNote: '长条身',
    parts: [PART.tail, PART.dorsal, PART.pectoral],
  },
  lamprey: {
    aspect: (s) => s.z > Math.max(s.x, s.y) * 3.5,
    aspectNote: '圆筒长身，两个背鳍和尾鳍褶，吸盘齿',
    parts: [PART.body, PART.eye, PART.tooth, PART.dorsal, PART.tail],
  },
  'garden-eel': {
    // 上身探出 ≥ 0.45，沙丘比探出的身子宽（说明沙丘在）。
    aspect: (s) => s.y > 0.55 && s.x > 0.3 && s.x < s.y,
    aspectNote: '沙丘里探出的直立上身',
    parts: [PART.body, PART.tail, PART.eye, PART.tooth],
  },
  monkfish: {
    aspect: (s) => s.x > s.y * 1.8 && s.z > s.y,
    aspectNote: '宽扁头',
    parts: [PART.pectoral, PART.tooth],
  },
  seahorse: {
    aspect: (s) => s.y > s.z && s.x < s.y * 0.35,
    aspectNote: '直立、侧扁',
    parts: [PART.body, PART.dorsal, PART.eye],
  },
  'sea-slug': {
    aspect: (s) => s.y < s.z * 0.5 && s.x < s.z,
    aspectNote: '贴地扁长，背上有鳃花与嗅角',
    parts: [PART.body, PART.extra, PART.tooth],
  },
  'blue-octopus': {
    aspect: (s) => s.y < s.x && Math.abs(s.x - s.z) < 0.2,
    aspectNote: '八腕向四周展开',
    parts: [PART.body, PART.tail],
  },
  cuttlefish: {
    aspect: (s) => s.y > s.x * 0.5 && s.z > s.x * 1.5,
    aspectNote: '圆鼓外套膜、前伸触腕、两侧鳍裙',
    parts: [PART.body, PART.tail, PART.eye, PART.extra],
  },
  fangtooth: {
    aspect: (s) => s.z > s.y * 1.5,
    aspectNote: '大头短深身、下颌大牙、头棘、小眼',
    parts: [PART.body, PART.tail, PART.eye, PART.tooth, PART.extra, PART.pectoral, PART.dorsal],
  },
  swallower: {
    aspect: (s) => s.z > s.y * 2,
    aspectNote: '细长身、下颌伸出、肚子鼓、钩牙',
    parts: [PART.body, PART.tail, PART.eye, PART.tooth, PART.extra, PART.pectoral, PART.dorsal],
  },
}

const ctx = new LowPolyModelContext(() => 0)
afterAll(() => ctx.dispose())

describe('new species anatomy guard rails', () => {
  for (const [shape, spec] of Object.entries(ANATOMY) as [FishShape, Anatomy][]) {
    it(`${shape}: ${spec.aspectNote}`, () => {
      for (const preview of [false, true]) {
        const geometry = createFishBatch(ctx, shape, 1, { underwater: false, preview }).mesh
          .geometry
        geometry.computeBoundingBox()
        const size = geometry.boundingBox!.getSize(new THREE.Vector3())
        expect(spec.aspect(size), `${shape} preview=${preview} size=${size.toArray()}`).toBe(true)
        const attr = geometry.getAttribute('aShape').array
        const parts = new Set<number>()
        for (let i = 1; i < attr.length; i += 3) parts.add(attr[i]!)
        for (const required of spec.parts) {
          expect(parts.has(required), `${shape} preview=${preview} lacks part ${required}`).toBe(
            true,
          )
        }
      }
    })
  }

  it('keeps garden eel and lamprey distinguishable by silhouette, not only by colour', () => {
    const size = (shape: FishShape) => {
      const g = createFishBatch(ctx, shape, 1, { underwater: false, preview: true }).mesh.geometry
      g.computeBoundingBox()
      return g.boundingBox!.getSize(new THREE.Vector3())
    }
    expect(size('garden-eel').distanceTo(size('lamprey'))).toBeGreaterThan(0.3)
  })

})
