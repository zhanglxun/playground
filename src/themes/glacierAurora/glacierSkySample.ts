import * as THREE from 'three'

/** Theme-local procedural sky study. It follows the scene's actual sun colour,
 * so the editor time slider and preview use the same day/twilight blend.
 */
export function createGlacierSkySample(): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { warmth: { value: 0 }, night: { value: 0 } },
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }`,
    fragmentShader: `varying vec2 vUv; uniform float warmth; uniform float night;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p) {
        vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
      }
      void main() {
        float height=smoothstep(0.60,1.0,vUv.y);
        vec3 low=mix(vec3(.58,.77,.87),vec3(1.0,.66,.48),warmth);
        vec3 high=mix(vec3(.25,.48,.69),vec3(.33,.43,.65),warmth);
        vec3 sky=mix(low,high,height);
        vec2 p=vUv*vec2(8.,43.);
        float n=noise(p)*.6+noise(p*2.1)*.27+noise(p*4.3)*.13;
        float cloud=smoothstep(.43,.72,n)*smoothstep(.61,.78,vUv.y)*.65;
        vec3 cloudColor=mix(vec3(.83,.89,.93),mix(vec3(1.,.72,.65),vec3(.68,.62,.77),height),warmth);
        sky=mix(sky,cloudColor,cloud);
        // Rare-night dressing: narrow, soft curtains stay behind the ice and
        // never compete with the sunset.  The irregular lower edge avoids a
        // synthetic full-width ribbon.
        float curtainNoise=noise(vec2(vUv.x*5.2, vUv.y*2.7))*0.42+noise(vec2(vUv.x*12.7, vUv.y))*0.18;
        float curtain=smoothstep(.47,.88,sin(vUv.x*18.+curtainNoise*5.)*.5+.5)
          *smoothstep(.58,.78,vUv.y+curtainNoise*.15)
          *(1.-smoothstep(.83,1.,vUv.y));
        vec3 aurora=mix(vec3(.28,.82,.72),vec3(.62,.42,.82),smoothstep(.66,.91,noise(vUv*vec2(8.,3.))));
        sky=mix(sky,aurora,curtain*night*.23);
        gl_FragColor=vec4(sky,1.0);
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  mesh.name = 'Glacier sunset sky study'
  mesh.frustumCulled = false
  mesh.renderOrder = -10000
  mesh.onBeforeRender = (_renderer, scene) => {
    const sun = scene.children.find((object) => object instanceof THREE.DirectionalLight) as
      THREE.DirectionalLight | undefined
    material.uniforms.warmth!.value = sun
      ? THREE.MathUtils.clamp((sun.color.r - sun.color.b - 0.12) * 2.7, 0, 1)
      : 0
    material.uniforms.night!.value = sun
      ? 1 - THREE.MathUtils.smoothstep(sun.intensity, 0.02, 0.38)
      : 0
  }
  return mesh
}
