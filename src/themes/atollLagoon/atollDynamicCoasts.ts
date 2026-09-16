import * as THREE from 'three'
import { isletCoastDistance, isletRadiusAt } from './atollIsletShape'

/** Three live editable roots drive both shader shore colour and CPU wave attenuation.
 * No image rebake while dragging. Uniform Y rotation/scale follow the editor contract.
 */
export class AtollDynamicCoasts {
  readonly inverse = Array.from({ length: 3 }, () => new THREE.Matrix4())
  readonly scales = new THREE.Vector3(1, 1, 1)
  readonly radii: THREE.DataTexture
  revision = 0
  private matrices = Array.from({ length: 3 }, () => new THREE.Matrix4().makeScale(0, 0, 0))
  private point = new THREE.Vector3()
  private scale = new THREE.Vector3()
  constructor(
    private roots: readonly THREE.Object3D[],
    private ids: readonly string[],
  ) {
    if (roots.length !== 3 || ids.length !== 3) throw new Error('Atoll needs exactly three islets')
    const width = 257
    const bytes = new Uint8Array(width * 3 * 4)
    for (let row = 0; row < 3; row++)
      for (let x = 0; x < width; x++) {
        const encoded = Math.round(isletRadiusAt(ids[row]!, (x / (width - 1)) * Math.PI * 2) * 1024)
        const offset = (row * width + x) * 4
        bytes[offset] = encoded >> 8
        bytes[offset + 1] = encoded & 255
        bytes[offset + 3] = 255
      }
    this.radii = new THREE.DataTexture(bytes, width, 3)
    this.radii.minFilter = this.radii.magFilter = THREE.LinearFilter
    this.radii.generateMipmaps = false
    this.radii.needsUpdate = true
    this.sync()
  }
  sync(): boolean {
    let changed = false
    this.roots.forEach((root, i) => {
      root.updateWorldMatrix(true, false)
      if (root.matrixWorld.equals(this.matrices[i]!)) return
      this.matrices[i]!.copy(root.matrixWorld)
      this.inverse[i]!.copy(root.matrixWorld).invert()
      root.getWorldScale(this.scale)
      this.scales.setComponent(i, Math.max(0.0001, Math.abs(this.scale.x)))
      changed = true
    })
    if (changed) this.revision++
    return changed
  }
  distance(x: number, z: number): number {
    let nearest = Infinity
    for (let i = 0; i < 3; i++) {
      this.point.set(x, 0, z).applyMatrix4(this.inverse[i]!)
      nearest = Math.min(
        nearest,
        isletCoastDistance(this.ids[i]!, this.point.x, this.point.z) * this.scales.getComponent(i),
      )
    }
    return nearest
  }
  attach(
    material: THREE.MeshStandardMaterial,
    palette: { shallow: number; shoal: number; lagoon: number },
  ) {
    const previous = material.onBeforeCompile
    const key = material.customProgramCacheKey()
    material.customProgramCacheKey = () => `${key}:live-islet-coasts-v1`
    material.onBeforeCompile = (shader, renderer) => {
      previous.call(material, shader, renderer)
      Object.assign(shader.uniforms, {
        atollCoastInverse: { value: this.inverse },
        atollCoastScale: { value: this.scales },
        atollCoastRadii: { value: this.radii },
        atollShallow: { value: new THREE.Color(palette.shallow) },
        atollShoal: { value: new THREE.Color(palette.shoal) },
        atollLagoon: { value: new THREE.Color(palette.lagoon) },
      })
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 atollCoastWorld;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\natollCoastWorld=(modelMatrix*vec4(transformed,1.)).xyz;',
        )
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
        varying vec3 atollCoastWorld;
        uniform mat4 atollCoastInverse[3]; uniform vec3 atollCoastScale;
        uniform sampler2D atollCoastRadii;
        uniform vec3 atollShallow, atollShoal, atollLagoon;
      `,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
        float shoreDistance=10000.;
        for(int island=0;island<3;island++){
          vec3 p=(atollCoastInverse[island]*vec4(atollCoastWorld,1.)).xyz;
          float angle=mod(atan(p.z,p.x)+6.283185307,6.283185307)/6.283185307;
          vec2 encoded=texture2D(atollCoastRadii,vec2((angle*256.+.5)/257.,(float(island)+.5)/3.)).rg;
          float radius=dot(encoded,vec2(63.75,.2490234375));
          shoreDistance=min(shoreDistance,(length(p.xz)-radius)*atollCoastScale[island]);
        }
        vec3 coastColour=mix(atollShallow,atollShoal,smoothstep(0.,6.,shoreDistance));
        coastColour=mix(coastColour,atollLagoon,smoothstep(6.,22.,shoreDistance));
        diffuseColor.rgb=mix(diffuseColor.rgb,coastColour,1.-smoothstep(6.,22.,shoreDistance));
      `,
        )
    }
    material.needsUpdate = true
  }
  dispose() {
    this.radii.dispose()
  }
}
