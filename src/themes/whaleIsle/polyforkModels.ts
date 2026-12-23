import * as THREE from 'three'

import cherry from './polyfork/cherryBlossom.json'
import lighthouse from './polyfork/lighthouse.json'

interface Baked {
  vertices: string
  colors: string
  indices: string
  palette: number[]
}
interface Source {
  source: string
  sourceUrl: string
  sha256: string
  license: string
  credit: string
  modifications: string
}

/** 解码离线烘焙的网格。 */
function decode(data: Baked, source: Source): THREE.BufferGeometry {
  const vertices = data.vertices.split(' ').map(Number),
    colors = data.colors.split(' ').map(Number),
    indices = data.indices.split(' ').map(Number)
  const palette = data.palette.map((hex) => new THREE.Color(hex))
  const position = new Float32Array(indices.length * 3),
    colour = new Float32Array(indices.length * 3)
  indices.forEach((index, i) => {
    for (let k = 0; k < 3; k++) position[i * 3 + k] = vertices[index * 3 + k]! / 100000
    palette[colors[index]!]!.toArray(colour, i * 3)
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(position, 3))
  g.setAttribute('color', new THREE.BufferAttribute(colour, 3))
  g.computeVertexNormals()
  g.userData.asset = {
    id: source.source,
    url: source.sourceUrl,
    sha256: source.sha256,
    license: source.license,
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    credit: source.credit,
    modifications: source.modifications,
  }
  return g
}

export const blossomTreeGeometry = () => decode(Object.values(cherry.meshes)[0]!, cherry)

export function lighthouseGeometries() {
  const m = lighthouse.meshes
  return {
    body: decode(m['lighthouse-body'], lighthouse),
    glass: decode(m['lantern-glass'], lighthouse),
    door: decode(m['door-leaf'], lighthouse),
  }
}
