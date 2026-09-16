import * as THREE from 'three'

const lightCache = new WeakMap<THREE.Scene, { frame: number; value: number }>()
/** Read the standard scene's lights; no second weather/day-clock implementation. */
export function bindAtollFoamLighting(
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>,
) {
  mesh.material.uniforms.foamLight = { value: 1 }
  mesh.onBeforeRender = (renderer, scene) => {
    let cached = lightCache.get(scene)
    if (!cached || cached.frame !== renderer.info.render.frame) {
      let light = 0
      scene.traverseVisible((object) => {
        if (object instanceof THREE.HemisphereLight || object instanceof THREE.DirectionalLight) {
          const c = object.color
          light +=
            (c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722) *
            object.intensity *
            (object instanceof THREE.HemisphereLight ? 0.45 : 0.25)
        }
      })
      cached = { frame: renderer.info.render.frame, value: THREE.MathUtils.clamp(light, 0.08, 1) }
      lightCache.set(scene, cached)
    }
    mesh.material.uniforms.foamLight!.value = cached.value
  }
}

/** A local, bounded shore ribbon: waves travel landward, break, then recede. */
export function createAtollShoreFoam(
  radiusAt: (angle: number) => number,
  y: number,
  beach?: { heightAt: (distance: number) => number },
) {
  const positions: number[] = []
  const uv: number[] = []
  const indices: number[] = []
  const segments = 128
  const distances = beach ? [-1.3, 0, 1.2, 2.5] : [0, 3.2]
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    for (const distance of distances) {
      const radius = radiusAt(angle) + distance
      positions.push(
        Math.cos(angle) * radius,
        beach ? beach.heightAt(distance) : y,
        Math.sin(angle) * radius,
      )
      uv.push(i / segments, beach ? (distance + 1.3) / 3.8 : distance / 3.2)
    }
    if (i < segments) {
      for (let j = 0; j < distances.length - 1; j++) {
        const a = i * distances.length + j,
          b = a + distances.length
        indices.push(a, b, a + 1, a + 1, b, b + 1)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { time: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: beach
      ? `varying vec2 vUv; uniform float time; uniform float foamLight;
      void main(){
        float shore=vUv.x*6.2831853;
        float progress=fract(time/5.5+sin(shore*3.)*.075);
        float front=.94-progress*.96+sin(shore*21.+time*.35)*.018;
        float d=vUv.y-front;
        float crest=exp(-pow(d/.052,2.));
        float lace=exp(-pow((d-.055)/.11,2.));
        float grain=fract(sin(dot(floor(vec2(vUv.x*1800.,vUv.y*130.)),vec2(127.1,311.7)))*43758.5453);
        float broken=smoothstep(-.6,.5,sin(shore*19.)+sin(shore*37.+time*.25));
        float envelope=smoothstep(0.,.12,progress)*(1.-smoothstep(.7,1.,progress));
        float second=exp(-pow((vUv.y-fract(front+.43))/.02,2.))*.22;
        float alpha=envelope*(crest+.7*lace*grain+second)*(.4+.6*broken)*.94;
        gl_FragColor=vec4(vec3(.97,1.,.98)*foamLight,clamp(alpha,0.,1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
      : `varying vec2 vUv; uniform float time; uniform float foamLight;
      void main(){
        float along=vUv.x*6.2831853;
        float phase=fract(time*.105+sin(along*7.)*.065);
        float crest=.88-phase*.78;
        float ripples=sin(along*47.+time*.5)*.018+sin(along*83.)*.012;
        float band=1.-smoothstep(.04,.12,abs(vUv.y-crest+ripples));
        float broken=smoothstep(-.65,.25,sin(along*19.+sin(along*5.)*2.));
        float life=sin(phase*3.14159265);
        float retreat=(1.-smoothstep(.0,.36,abs(vUv.y-crest-.18)))*.15;
        gl_FragColor=vec4(vec3(.96,1.,.97)*foamLight,(band+retreat)*broken*life*.86);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Travelling broken shore foam'
  mesh.renderOrder = 2
  bindAtollFoamLighting(mesh)
  return {
    mesh,
    update: (time: number) => {
      material.uniforms.time!.value = time
    },
  }
}
