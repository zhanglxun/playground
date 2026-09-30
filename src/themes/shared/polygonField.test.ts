import { describe, expect, it } from 'vitest'

import {
  containsPoint,
  distanceToPolygon,
  outwardNormals,
  resamplePolygon,
  signedArea,
  signedDistance,
} from './polygonField'

const square = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
] as const
const reversed = [...square].reverse()

describe('平面多边形工具', () => {
  it('点在多边形内与两种绕向无关', () => {
    for (const polygon of [square, reversed]) {
      expect(containsPoint(5, 5, polygon)).toBe(true)
      expect(containsPoint(-1, 5, polygon)).toBe(false)
      expect(containsPoint(5, 11, polygon)).toBe(false)
    }
  })

  it('距离与有符号距离', () => {
    expect(distanceToPolygon(5, 5, square)).toBeCloseTo(5)
    expect(distanceToPolygon(13, 14, square)).toBeCloseTo(5)
    expect(signedDistance(5, 5, square)).toBeCloseTo(-5)
    expect(signedDistance(12, 5, square)).toBeCloseTo(2)
  })

  it('外法线在两种绕向下都指向多边形外侧', () => {
    for (const polygon of [square, reversed]) {
      expect(Math.sign(signedArea(polygon))).not.toBe(0)
      const normals = outwardNormals(polygon)
      polygon.forEach(([x, z], index) => {
        const [nx, nz] = normals[index]!
        expect(Math.hypot(nx, nz)).toBeCloseTo(1)
        expect(containsPoint(x! + nx * 0.5, z! + nz * 0.5, polygon)).toBe(false)
        expect(containsPoint(x! - nx * 0.5, z! - nz * 0.5, polygon)).toBe(true)
      })
    }
  })

  it('重采样保留原顶点、边长不超过间距', () => {
    const points = resamplePolygon(square, 3)
    for (const corner of square) expect(points).toContainEqual([corner[0], corner[1]])
    for (let i = 0; i < points.length; i++) {
      const [ax, az] = points[i]!
      const [bx, bz] = points[(i + 1) % points.length]!
      expect(Math.hypot(bx - ax, bz - az)).toBeLessThanOrEqual(3 + 1e-9)
    }
  })
})

describe('折线最近点', () => {
  it('给出距离与按弧长归一化的位置', async () => {
    const { nearestOnPolyline } = await import('./polygonField')
    const line = [
      [0, 0],
      [10, 0],
      [10, 10],
    ] as const
    expect(nearestOnPolyline(5, 3, line)).toEqual({ distance: 3, t: 0.25 })
    const end = nearestOnPolyline(13, 12, line)
    expect(end.t).toBe(1)
    expect(end.distance).toBeCloseTo(Math.hypot(3, 2))
  })
})
