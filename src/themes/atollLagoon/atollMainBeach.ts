import * as THREE from 'three'

/** Keep the existing beach silhouette, replacing its vertical skirt with a sand profile.
 * The editable/buildable grass plate is deliberately untouched. */
export function softenAtollMainBeach(plate: THREE.Group, top: number, water: number) {
  const mesh = plate.children[0] as THREE.InstancedMesh
  const old = mesh.geometry.getAttribute('position')
  const segments = (old.count - 1) / 2
  const radii = Array.from({ length: segments }, (_, i) =>
    Math.hypot(old.getX(1 + i * 2), old.getZ(1 + i * 2)),
  )
  const radiusAt = (angle: number) => {
    const f = ((((angle / (Math.PI * 2)) % 1) + 1) % 1) * segments
    const i = Math.floor(f)
    return THREE.MathUtils.lerp(radii[i]!, radii[(i + 1) % segments]!, f - i)
  }
  // Keep the waterline inside the former skirt: softness must not consume the
  // existing sailing corridor by adding several units of exposed sand.
  const offsets = [-2.4, -1, 0, 1.8, 9]
  const heights = [top, top - 0.12, water + 0.08, water - 0.5, water - 4.01]
  const heightAt = (distance: number) => {
    for (let i = 1; i < offsets.length; i++) {
      if (distance <= offsets[i]!) {
        const t = THREE.MathUtils.clamp(
          (distance - offsets[i - 1]!) / (offsets[i]! - offsets[i - 1]!),
          0,
          1,
        )
        return THREE.MathUtils.lerp(heights[i - 1]!, heights[i]!, t)
      }
    }
    return heights[4]!
  }
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const dry = new THREE.Color(0xf1d89d),
    wet = new THREE.Color(0xb5a477)
  const shallow = new THREE.Color(0x9eeed4),
    shoal = new THREE.Color(0x5fd8c6)
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    for (let j = 0; j < offsets.length; j++) {
      const r = radiusAt(angle) + offsets[j]!,
        y = heights[j]!
      positions.push(Math.cos(angle) * r, y, Math.sin(angle) * r)
      const h = y - water
      const color =
        h >= 0
          ? wet.clone().lerp(dry, THREE.MathUtils.smoothstep(h, 0.08, 0.8))
          : wet
              .clone()
              .lerp(shallow, THREE.MathUtils.smoothstep(-h, 0, 1.4))
              .lerp(shoal, THREE.MathUtils.smoothstep(-h, 1.4, 4))
      colors.push(color.r, color.g, color.b)
      if (i < segments && j < offsets.length - 1) {
        const a = i * offsets.length + j,
          b = a + offsets.length
        indices.push(a, b, a + 1, a + 1, b, b + 1)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const time = { value: 0 }
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.beachTime = time
    shader.uniforms.beachWater = { value: water }
    shader.vertexShader = 'varying vec3 beachPoint;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nbeachPoint=position;',
    )
    shader.fragmentShader =
      'varying vec3 beachPoint; uniform float beachTime; uniform float beachWater;\n' +
      shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float h=beachPoint.y-beachWater;
      float wetBand=(1.-smoothstep(.1,.7,h))*smoothstep(-.2,.0,h);
      float wash=.5+.5*sin(beachTime*1.14+beachPoint.x*.15+beachPoint.z*.12);
      float grain=fract(sin(dot(beachPoint.xz,vec2(127.1,311.7)))*43758.5453);
      diffuseColor.rgb *= 1.-wetBand*wash*.08+(grain-.5)*.025*smoothstep(0.,.3,h);
      vec2 q=beachPoint.xz*2.5;
      q+=vec2(sin(q.y*.67+beachTime*.4),cos(q.x*.6-beachTime*.3))*.65;
      float caustic=pow(1.-smoothstep(.015,.15,abs(sin(q.x+sin(q.y*.7))+sin(q.y+cos(q.x*.6)))),2.);
      diffuseColor.rgb+=vec3(.022,.035,.027)*caustic*(1.-smoothstep(-.08,.08,h))*(1.-smoothstep(2.,4.,-h));`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\nroughnessFactor=mix(.5,1.,smoothstep(.05,.7,abs(beachPoint.y-beachWater)));',
    )
  }
  material.customProgramCacheKey = () => 'atoll-main-soft-beach-v1'
  mesh.geometry.dispose()
  ;(mesh.material as THREE.Material).dispose()
  mesh.geometry = geometry
  mesh.material = material
  mesh.setMatrixAt(0, new THREE.Matrix4())
  mesh.instanceMatrix.needsUpdate = true
  mesh.name = 'Continuous main-island dry wet sand slope'
  // Exact zero crossing of the sampled profile, shared by foam and shallow water.
  const crossing = (1.8 * 0.08) / 0.58
  return {
    radiusAt: (angle: number) => radiusAt(angle) + crossing,
    heightAt: (distanceFromWater: number) => heightAt(distanceFromWater + crossing),
    update: (elapsed: number) => {
      time.value = elapsed
    },
  }
}
