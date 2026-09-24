import * as THREE from 'three'
import { LowPolyModelContext, type Vec3 } from '../shared/lowPolyModelContext'

/** Cottage-local placement stays within the existing protected garden. */
export function buildJadeGardenSign(ctx: LowPolyModelContext, root: THREE.Group): void {
  const x = 6.0,
    z = 7.4
  const box = (color: number, p: Vec3, s: Vec3, tilt = 0) =>
    ctx.add(root, ctx.box, color, [x + p[0], p[1], z + p[2]], s, [0, 0, tilt])
  for (const side of [-1, 1]) {
    box(0x846444, [side * 0.87, 1.25, 0], [0.17, 2.5, 0.2])
    box(0xc69b58, [side * 0.66, 3.07, 0], [1.52, 0.16, 0.92], -side * 0.3)
  }
  box(0xa77e48, [0, 2.08, 0], [2.34, 1.54, 0.2])
  box(0x417b61, [0, 2.1, 0.12], [2.1, 1.29, 0.07])
  box(0xe0ba74, [0, 3.31, 0], [0.18, 0.15, 1.02])
  if (typeof document === 'undefined') return
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 384
  const g = canvas.getContext('2d')!
  g.fillStyle = '#417b61'
  g.fillRect(0, 0, 640, 384)
  g.strokeStyle = '#e6d8a7'
  g.lineWidth = 5
  g.beginPath()
  g.ellipse(320, 153, 106, 105, 0, 0, Math.PI * 2)
  g.stroke()
  g.fillStyle = '#c8d394'
  g.beginPath()
  g.moveTo(245, 202)
  g.lineTo(303, 102)
  g.lineTo(342, 162)
  g.lineTo(373, 127)
  g.lineTo(402, 202)
  g.closePath()
  g.fill()
  g.fillStyle = '#fff1cc'
  g.textAlign = 'center'
  g.font = 'bold 56px sans-serif'
  g.fillText('山岚小舍', 320, 320)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  ctx.textures.add(texture)
  const panel = new THREE.Mesh(
    ctx.geometry(new THREE.PlaneGeometry(2.05, 1.23)),
    ctx.material(new THREE.MeshStandardMaterial({ map: texture, roughness: 0.92 })),
  )
  panel.name = '山岚小舍 · 屋檐花园牌'
  panel.position.set(x, 2.1, z + 0.161)
  root.add(panel)
}
