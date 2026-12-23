import * as THREE from 'three'

import type { WhaleActing } from './whaleDirector'

const COUNT = 11

/** 海鸥：绕着岛盘旋；鲸醒来的一刻整群惊起、散开，再慢慢落回原来的圈子。 */
export function createWhaleGulls() {
  // 每只 6 个三角：身体两片 + 每侧翅膀两片，翅尖位移在顶点着色器里做。
  const v = [
    // 身体
    [0, 0, 1.1],
    [-0.2, 0, -0.7],
    [0.2, 0, -0.7],
    [0, 0.12, 0.7],
    [0.2, 0, -0.7],
    [-0.2, 0, -0.7],
    // 右翅
    [0.1, 0.05, 0.42],
    [1.35, 0.16, 0.16],
    [0.1, 0.05, -0.28],
    [1.35, 0.16, 0.16],
    [2.5, 0.05, -0.42],
    [0.1, 0.05, -0.28],
    // 左翅
    [-0.1, 0.05, 0.42],
    [-0.1, 0.05, -0.28],
    [-1.35, 0.16, 0.16],
    [-1.35, 0.16, 0.16],
    [-0.1, 0.05, -0.28],
    [-2.5, 0.05, -0.42],
  ] as const
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3))
  geometry.setAttribute(
    'color',
    new THREE.Float32BufferAttribute(
      v.flatMap(([x]) => (Math.abs(x) > 2 ? [0.24, 0.27, 0.3] : [0.98, 0.98, 0.95])),
      3,
    ),
  )
  geometry.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      v.flatMap(() => [0, 1, 0]),
      3,
    ),
  )
  const clock = { value: 0 }
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.9,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.gullTime = clock
    shader.vertexShader =
      'uniform float gullTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float gullSeed = float(gl_InstanceID) * 1.7;
        // 扇几下、滑一阵。
        float gullBeat = smoothstep(-.2, .5, sin(gullTime * .55 + gullSeed));
        float gullSpan = abs(position.x);
        transformed.y += gullSpan * gullSpan * .13 * sin(gullTime * 7.5 + gullSeed) * (.18 + .82 * gullBeat) + gullSpan * .09;`,
      )
  }
  material.customProgramCacheKey = () => 'whale-gulls-v1'
  const mesh = new THREE.InstancedMesh(geometry, material, COUNT)
  mesh.name = '海鸥'
  mesh.castShadow = true
  mesh.frustumCulled = false
  const matrix = new THREE.Matrix4(),
    position = new THREE.Vector3(),
    turn = new THREE.Euler(),
    quaternion = new THREE.Quaternion(),
    scale = new THREE.Vector3()
  return {
    mesh,
    update(acting: Readonly<WhaleActing>, time: number) {
      clock.value = time
      const startle = Math.sin(Math.PI * Math.min(1, acting.awake)) * 1
      for (let i = 0; i < COUNT; i++) {
        const cx = i % 3 === 0 ? 122 : i % 3 === 1 ? 18 : -60,
          cz = i % 3 === 0 ? 48 : i % 3 === 1 ? 74 : 36
        const radius = (13 + ((i * 5) % 17)) * (1 + startle * 0.9)
        const rate = (0.2 + (i % 4) * 0.035) * (i % 2 ? 1 : -1)
        const a = time * rate + i * 2.3
        position.set(
          cx + Math.cos(a) * radius,
          25 + (i % 5) * 4 + Math.sin(time * 0.4 + i) * 1.6 + startle * 9,
          cz + Math.sin(a) * radius * 0.8,
        )
        const dir = Math.sign(rate)
        turn.set(0, Math.atan2(-Math.sin(a) * dir, Math.cos(a) * 0.8 * dir), 0.32 * dir, 'YXZ')
        quaternion.setFromEuler(turn)
        matrix.compose(position, quaternion, scale.setScalar(0.72))
        mesh.setMatrixAt(i, matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    },
    dispose() {
      mesh.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
