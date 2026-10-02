import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import { createLighthouseBeam } from '../shared/lighthouseBeam'
import { readWorldAmbient } from '../shared/softMist'
import { GROUND_Y } from './cliffFortressLand'

/**
 * 岬角灯塔与守塔人小屋（地标组局部坐标，地面 y = 0）。
 *
 * 参照 `concept-v03-lighthouse-studies.jpg`：白色圆塔、黑色回廊栏杆、玻璃灯室、红色圆顶；
 * 塔脚一栋白墙红瓦的守塔小屋，外面一圈低矮的白院墙。尺寸沿用旧 Blender 灯塔
 * （塔高约 11.8、小屋伸向 +x），场景编辑器里的摆位不用改。
 *
 * 光束只在夜里显现：白天透明度为 0，按世界环境的日照强度渐显，缓慢扫过海面。
 */

const WHITE = new THREE.Color(0xf3efe6)
const SHADE_WHITE = new THREE.Color(0xe4ded2)
const STONE = new THREE.Color(0xc9bba0)
const IRON = new THREE.Color(0x2e3134)
const GLASS = new THREE.Color(0xfff0bf)
const RED = new THREE.Color(0xc23c2c)
const ROOF = new THREE.Color(0xc0572f)
const DOOR = new THREE.Color(0x2f6f9a)

function paint(geometry: THREE.BufferGeometry, colour: THREE.Color): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  g.deleteAttribute('uv')
  g.computeVertexNormals()
  const normal = g.getAttribute('normal')
  const colors = new Float32Array(normal.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < normal.count; i++) {
    const ny = normal.getY(i)
    c.copy(colour).multiplyScalar(ny > 0.6 ? 1.05 : ny < -0.6 ? 0.7 : 0.96)
    colors.set([c.r, c.g, c.b], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return g
}

function at(g: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry {
  g.translate(x, y, z)
  return g
}

/** 塔身顶高（局部）：灯室与光束从这里出。 */
export const LANTERN_Y = 9.6

export function buildLighthouse(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const add = (g: THREE.BufferGeometry, c: THREE.Color) => parts.push(paint(g, c))
  // 塔基与塔身：上细下粗的白色圆塔。
  add(at(new THREE.CylinderGeometry(1.9, 2.05, 0.6, 14), 0, 0.3, 0), STONE)
  add(at(new THREE.CylinderGeometry(1.08, 1.45, 8.2, 14), 0, 0.6 + 4.1, 0), WHITE)
  // 两扇小窗，朝默认镜头一侧（+x、+z）。
  for (const [y, yaw] of [
    [3.2, Math.PI / 4],
    [6.1, Math.PI / 4 + 0.3],
  ] as const) {
    const window = new THREE.BoxGeometry(0.34, 0.6, 0.12)
    window.translate(0, 0, 1.3 - y * 0.03)
    window.rotateY(yaw)
    add(at(window, 0, y, 0), DOOR)
  }
  // 回廊平台、栏杆、灯室、圆顶。
  add(at(new THREE.CylinderGeometry(1.6, 1.25, 0.35, 14), 0, 8.95, 0), IRON)
  const rail = new THREE.TorusGeometry(1.5, 0.05, 4, 20)
  rail.rotateX(Math.PI / 2)
  add(at(rail, 0, 9.55, 0), IRON)
  for (let k = 0; k < 10; k++) {
    const post = new THREE.CylinderGeometry(0.04, 0.04, 0.45, 4)
    const angle = (k / 10) * Math.PI * 2
    add(at(post, Math.cos(angle) * 1.5, 9.33, Math.sin(angle) * 1.5), IRON)
  }
  add(at(new THREE.CylinderGeometry(0.82, 0.82, 1.2, 12), 0, 9.72, 0), GLASS)
  add(at(new THREE.CylinderGeometry(0.95, 0.95, 0.12, 12), 0, 10.38, 0), IRON)
  add(at(new THREE.SphereGeometry(1.0, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0, 10.42, 0), RED)
  add(at(new THREE.SphereGeometry(0.16, 6, 4), 0, 11.45, 0), IRON)
  // 守塔小屋：挨着塔脚往 +x 伸出，四坡红瓦，蓝门。
  add(at(new THREE.BoxGeometry(4.6, 2.5, 3.4), 3.5, 1.25, 0.2), SHADE_WHITE)
  const roof = new THREE.ConeGeometry(3.4, 1.3, 4)
  roof.rotateY(Math.PI / 4)
  roof.scale(1.02, 1, 0.75)
  add(at(roof, 3.5, 3.15, 0.2), ROOF)
  add(at(new THREE.BoxGeometry(0.8, 1.45, 0.06), 3.1, 0.73, 1.93), DOOR)
  for (const x of [2.0, 4.8]) add(at(new THREE.BoxGeometry(0.6, 0.6, 0.06), x, 1.45, 1.93), DOOR)
  // 院墙：一圈及腰高的白墙，前面留口。
  const wall = (w: number, d: number, x: number, z: number) =>
    add(at(new THREE.BoxGeometry(w, 0.7, d), x, 0.35, z), WHITE)
  wall(9.4, 0.3, 1.9, -2.9)
  wall(0.3, 6.8, -2.8, 0.5)
  wall(0.3, 6.8, 6.6, 0.5)
  wall(3.2, 0.3, -1.2, 3.9)
  wall(3.2, 0.3, 5.0, 3.9)
  return mergeGeometries(parts)!
}

export interface LighthouseBeam {
  root: THREE.Group
  update: (time: number, world: THREE.Object3D) => void
  dispose: () => void
}

/** 夜里扫过海面的光束（局部坐标，挂在灯塔地标组下）。 */
export function createCliffLighthouseBeam(): LighthouseBeam {
  // 叠加混合：光束读成光，而不是一根半透明的实心管子。
  const material = new THREE.MeshBasicMaterial({
    color: 0xffe7a8,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const beam = createLighthouseBeam({
    material,
    length: 30,
    farRadius: 2,
    originHeight: GROUND_Y + LANTERN_Y,
    groundY: 0,
    tiltRadians: 0.05,
    doubleSided: true,
  })
  beam.position.y = LANTERN_Y
  beam.visible = false
  return {
    root: beam,
    update(time, world) {
      const night = 1 - THREE.MathUtils.smoothstep(readWorldAmbient(world).daylight, 0.25, 0.6)
      material.opacity = night * 0.2
      beam.visible = night > 0.01
      beam.rotation.y = time * 0.6
    },
    dispose() {
      beam.traverse((object) => {
        if (object instanceof THREE.Mesh) object.geometry.dispose()
      })
      material.dispose()
    },
  }
}
