import * as THREE from 'three'

/** 单位三角棱柱：底宽 1（x ±0.5）、高 1（y 0→1）、进深 1（z ±0.5），屋脊沿 x。 */
export function gablePrism(): THREE.BufferGeometry {
  // 屋脊沿 x：截面是 yz 平面里的三角形。
  const a = [-0.5, 0, -0.5],
    b = [-0.5, 0, 0.5],
    c = [-0.5, 1, 0],
    d = [0.5, 0, -0.5],
    e = [0.5, 0, 0.5],
    f = [0.5, 1, 0]
  const tris = [
    [a, c, b],
    [d, e, f],
    [a, d, f],
    [a, f, c],
    [b, c, f],
    [b, f, e],
    [a, b, e],
    [a, e, d],
  ]
  // 绕序自动朝外：每个三角形的法线背离棱柱形心，不靠手排顶点顺序。
  const centre = new THREE.Vector3(0, 1 / 3, 0)
  const [p, q, r] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const oriented = tris.map(([u, v, w]) => {
    p.fromArray(u!)
    q.fromArray(v!)
    r.fromArray(w!)
    const normal = q.clone().sub(p).cross(r.clone().sub(p))
    const outward = p.clone().add(q).add(r).divideScalar(3).sub(centre)
    return normal.dot(outward) >= 0 ? [u!, v!, w!] : [u!, w!, v!]
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(oriented.flat(2), 3))
  geometry.computeVertexNormals()
  return geometry
}
