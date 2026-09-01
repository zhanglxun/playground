import * as THREE from 'three'

/**
 * A refined, procedural Sydney Opera House built with the img2threejs
 * methodology: a shared material/texture/geometry cache (`Ctx`) threaded
 * through small component builders, Canvas procedural textures for surface
 * detail (chevron shell tiles, granite podium), and explicit resource
 * disposal. See docs/design/specs — this is the "精细化建筑" reference build.
 */
export interface OperaHouseModel {
  readonly group: THREE.Group
  /** Release every GPU resource owned by the model. */
  dispose(): void
}

interface Ctx {
  readonly geometries: THREE.BufferGeometry[]
  readonly materials: THREE.Material[]
  readonly textures: THREE.Texture[]
  readonly mats: Record<string, THREE.MeshStandardMaterial>
  shellGeometry: THREE.BufferGeometry | null
}

function createCanvas(w: number, h: number): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas.getContext('2d')
}

/**
 * The shell cladding: Utzon's ~1M glossy tiles laid in chevron courses of two
 * tones (bright lily-white + warmer cream) over radial rib seams, with a crisp
 * bright ridge down the centre (the sail's spine) and darker flanks.
 * Texture V = base→apex, texture U = across the width (ridge at U centre).
 */
function createShellTexture(ctx: Ctx): THREE.MeshStandardMaterial {
  const w = 256
  const h = 512
  const g = createCanvas(w, h)
  if (!g) {
    const flat = new THREE.MeshStandardMaterial({ color: 0xece2cd, roughness: 0.42 })
    ctx.materials.push(flat)
    return flat
  }

  const ribs = 18
  const bands = 52
  const tileW = w / ribs
  const bandH = h / bands
  // Near-white ceramic with only a faint cream alternation, so at building
  // scale the shells read white with rib seams, not a busy two-tone checker.
  const white = '#f8f4ec'
  const cream = '#ece2cf'

  g.fillStyle = white
  g.fillRect(0, 0, w, h)

  // Chevron tile courses: tone alternates by (band ± distance-from-ridge) so the
  // seams read as V-shaped chevrons converging on the spine once curved.
  for (let b = 0; b < bands; b++) {
    const y = b * bandH
    for (let r = 0; r < ribs; r++) {
      const x = r * tileW
      const distFromRidge = Math.floor(Math.abs(r - (ribs - 1) / 2))
      const phase = (b + distFromRidge) % 2
      g.fillStyle = phase === 0 ? white : cream
      g.fillRect(x + 0.4, y + 0.4, tileW - 0.8, bandH - 0.8)
    }
  }

  // Radial rib seams (vertical in texture → converge at apex on the surface).
  g.strokeStyle = 'rgba(120,108,86,0.55)'
  g.lineWidth = 1
  for (let r = 0; r <= ribs; r++) {
    g.beginPath()
    g.moveTo(r * tileW, 0)
    g.lineTo(r * tileW, h)
    g.stroke()
  }
  // Tile course seams (horizontal, fainter).
  g.strokeStyle = 'rgba(120,108,86,0.20)'
  for (let b = 0; b <= bands; b++) {
    g.beginPath()
    g.moveTo(0, b * bandH)
    g.lineTo(w, b * bandH)
    g.stroke()
  }

  // Ridge highlight + gently shaded flanks (subtle, so shells stay bright white).
  const shade = g.createLinearGradient(0, 0, w, 0)
  shade.addColorStop(0, 'rgba(120,108,86,0.14)')
  shade.addColorStop(0.5, 'rgba(255,255,255,0.06)')
  shade.addColorStop(1, 'rgba(120,108,86,0.14)')
  g.fillStyle = shade
  g.fillRect(0, 0, w, h)
  g.strokeStyle = 'rgba(255,252,245,0.85)'
  g.lineWidth = 2
  g.beginPath()
  g.moveTo(w / 2, 0)
  g.lineTo(w / 2, h)
  g.stroke()

  const tex = new THREE.CanvasTexture(g.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  ctx.textures.push(tex)
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    color: 0xfffdf7,
    roughness: 0.5,
    metalness: 0.0,
    side: THREE.DoubleSide,
  })
  ctx.materials.push(mat)
  return mat
}

/** Warm reconstituted-granite podium: tan aggregate base with speckle + tier lines. */
function createGraniteTexture(ctx: Ctx): THREE.MeshStandardMaterial {
  const size = 256
  const g = createCanvas(size, size)
  if (!g) {
    const flat = new THREE.MeshStandardMaterial({ color: 0xac8a68, roughness: 0.92 })
    ctx.materials.push(flat)
    return flat
  }
  g.fillStyle = '#b0906c'
  g.fillRect(0, 0, size, size)
  for (let i = 0; i < 1400; i++) {
    const x = Math.random() * size
    const y = Math.random() * size
    const light = Math.random() > 0.5
    g.fillStyle = light ? 'rgba(214,190,158,0.5)' : 'rgba(120,92,64,0.5)'
    g.fillRect(x, y, 1.4, 1.4)
  }
  g.strokeStyle = 'rgba(90,68,46,0.35)'
  g.lineWidth = 1
  for (let i = 1; i < 6; i++) {
    const y = (size / 6) * i
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(size, y)
    g.stroke()
  }
  const tex = new THREE.CanvasTexture(g.canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(3, 2)
  tex.anisotropy = 8
  ctx.textures.push(tex)
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0.02 })
  ctx.materials.push(mat)
  return mat
}

/**
 * One shell as a spherical gore — the authentic "spherical solution": a wedge
 * of a sphere that narrows to a point at the top pole (the apex) and widens
 * toward the base, its spine (ridge) bulging outward. Built once at unit size
 * and instanced via per-shell scale, so all sails share this geometry.
 */
function createShellGeometry(): THREE.BufferGeometry {
  const segU = 32
  const segV = 24
  const radius = 1
  const backFactor = 0.26 // flatter back → keeps the sharp sail profile while solid
  const thetaMax = THREE.MathUtils.degToRad(85)
  const thetaMin = THREE.MathUtils.degToRad(2.5) // near the pole → a sharp apex, not a dome
  const phiHalf = 0.56 // narrower gore → taller, sharper Utzon sails
  // Pinch the gore's width toward the apex (beyond the natural sinθ taper) so the
  // sail narrows to a crisp point instead of a rounded cap.
  const apexPinch = (u: number): number => 1 - 0.35 * u * u

  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const stride = segV + 1
  const skinVerts = (segU + 1) * (segV + 1)

  // A closed solid "pod": a fully convex front face (toward the harbour, -Z) and
  // a flatter convex back face (+Z) sharing the same width/height, sealed at the
  // rim. The two faces bulge apart in Z, so every cross-section is a filled convex
  // loop — the sail is solid from every angle, never a see-through shell.
  const pushSkin = (zFactor: number): void => {
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU
      const theta = THREE.MathUtils.lerp(thetaMax, thetaMin, u)
      const st = Math.sin(theta)
      const ct = Math.cos(theta)
      const pinch = apexPinch(u)
      for (let iv = 0; iv <= segV; iv++) {
        const v = iv / segV
        const phi = (v - 0.5) * 2 * phiHalf * pinch
        positions.push(
          radius * st * Math.sin(phi),
          radius * ct,
          zFactor * radius * st * Math.cos(phi),
        )
        uvs.push(v, u)
      }
    }
  }
  pushSkin(-1) // front convex, toward the harbour
  pushSkin(backFactor) // back convex, flatter

  // Front face (wound outward, -Z).
  for (let iu = 0; iu < segU; iu++) {
    for (let iv = 0; iv < segV; iv++) {
      const a = iu * stride + iv
      indices.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1)
    }
  }
  // Back face (reversed winding so it faces outward, +Z).
  for (let iu = 0; iu < segU; iu++) {
    for (let iv = 0; iv < segV; iv++) {
      const a = skinVerts + iu * stride + iv
      indices.push(a, a + 1, a + stride, a + 1, a + stride + 1, a + stride)
    }
  }
  // Seal the four boundary edges (base, apex, both sides) so the pod is watertight.
  const seam = (o: number, i: number): void => {
    indices.push(o, i, o + 1, o + 1, i, i + 1)
  }
  for (let iv = 0; iv < segV; iv++) seam(iv, skinVerts + iv) // base rim (u=0)
  const apex = segU * stride
  for (let iv = 0; iv < segV; iv++) seam(apex + iv, skinVerts + apex + iv) // apex rim
  for (let iu = 0; iu < segU; iu++) {
    const oL = iu * stride
    seam(oL, skinVerts + oL) // left edge (v=0)
    const oR = iu * stride + segV
    seam(oR, skinVerts + oR) // right edge (v=segV)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  geo.computeBoundingBox()
  const bb = geo.boundingBox!
  // Base to y=0, and centre the pod on Z so spec.z is the sail's visual centre.
  geo.translate(0, -bb.min.y, -(bb.min.z + bb.max.z) / 2)
  return geo
}

interface ShellSpec {
  x: number
  z: number
  /** apex height, world units */
  h: number
  /** full base width */
  w: number
  /** base depth (spine reach) */
  d: number
  /** forward lean of the apex toward the harbour (radians) */
  lean: number
  /** yaw twist (radians) */
  yaw: number
}

function placeShell(ctx: Ctx, mat: THREE.Material, s: ShellSpec): THREE.Mesh {
  if (!ctx.shellGeometry) {
    ctx.shellGeometry = createShellGeometry()
    ctx.geometries.push(ctx.shellGeometry)
  }
  const mesh = new THREE.Mesh(ctx.shellGeometry, mat)
  // Unit geometry: height ≈ 0.91, width ≈ 1.06, depth ≈ 1.25 — normalise to spec.
  mesh.scale.set(s.w / 1.06, s.h / 0.91, s.d / 1.25)
  mesh.position.set(s.x, 0, s.z)
  mesh.rotation.set(-s.lean, s.yaw, 0)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

// Concert Hall — the larger vault (inland row), a continuous ridge growing toward
// the harbour, with a terminal shell curling forward over the mouth.
const HALL_A: readonly ShellSpec[] = [
  { x: -9, z: 2.0, h: 9, w: 8.5, d: 7, lean: 0.16, yaw: 0.05 },
  { x: -5.4, z: 1.6, h: 13.5, w: 9.4, d: 8, lean: 0.11, yaw: 0.0 },
  { x: -1.4, z: 1.4, h: 17, w: 10, d: 9, lean: 0.08, yaw: -0.03 },
  { x: 3, z: 2.2, h: 11.5, w: 10.4, d: 6.8, lean: 0.52, yaw: -0.05 },
]

// Opera Theatre — the visibly smaller vault, staggered forward (toward the harbour,
// -Z) and half a bay along +X so it nests between the Concert Hall shells.
const HALL_B: readonly ShellSpec[] = [
  { x: -5.6, z: -2.4, h: 6, w: 6, d: 5, lean: 0.22, yaw: 0.05 },
  { x: -2.4, z: -2.8, h: 8.8, w: 6.8, d: 6, lean: 0.14, yaw: 0.0 },
  { x: 1, z: -2.6, h: 11, w: 7.2, d: 6.6, lean: 0.11, yaw: -0.03 },
  { x: 4.4, z: -1.8, h: 7.5, w: 7.6, d: 5, lean: 0.52, yaw: -0.05 },
]

// Bennelong restaurant — the small detached shells out toward the point (+X).
const RESTAURANT: readonly ShellSpec[] = [
  { x: 10.2, z: -0.6, h: 4.6, w: 4.6, d: 4.2, lean: 0.26, yaw: 0.12 },
  { x: 12.2, z: 0.0, h: 3.6, w: 4.8, d: 3.6, lean: 0.56, yaw: -0.12 },
]

function buildShells(ctx: Ctx): THREE.Group {
  const shellMat = createShellTexture(ctx)
  const group = new THREE.Group()
  group.name = 'Opera Shells'
  for (const spec of [...HALL_A, ...HALL_B, ...RESTAURANT]) {
    group.add(placeShell(ctx, shellMat, spec))
  }
  return group
}

/** The tiered granite podium, the building body, and the monumental front steps. */
function buildPodium(ctx: Ctx): THREE.Group {
  const granite = createGraniteTexture(ctx)
  const group = new THREE.Group()
  group.name = 'Opera Podium'

  const box = (w: number, hgt: number, d: number, y: number, x = 0, z = 0): THREE.Mesh => {
    const geo = new THREE.BoxGeometry(w, hgt, d)
    ctx.geometries.push(geo)
    const mesh = new THREE.Mesh(geo, granite)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
  }

  // Broad esplanade base, then two stepped tiers lifting the shells.
  group.add(box(50, 1.6, 32, 0.8, 1, 0))
  group.add(box(38, 2.2, 22, 2.5, 1, 0))
  group.add(box(31, 2.6, 15, 4.4, 0.5, 0.5))

  // The monumental ceremonial staircase on the LAND side (+Z), facing the city —
  // the harbour side (-Z) drops straight to the water.
  for (let i = 0; i < 7; i++) {
    const stepW = 30 - i * 1.6
    group.add(box(stepW, 0.6, 1.9, 4.0 - i * 0.52, 1, 8.5 + i * 1.9))
  }

  return group
}

/** Bronze-tinted glass curtain walls set into the harbour-facing openings. */
function buildGlass(ctx: Ctx): THREE.Group {
  // Double-sided and self-lit (emissive) so the glass never renders as a black
  // slab from the back, and metallic so it reads as sunlit bronze curtain wall.
  const glass = new THREE.MeshStandardMaterial({
    color: 0x6b4f30,
    roughness: 0.16,
    metalness: 0.5,
    emissive: 0x4a3316,
    emissiveIntensity: 0.65,
    transparent: true,
    opacity: 0.86,
    side: THREE.DoubleSide,
  })
  ctx.materials.push(glass)
  ctx.mats.glass = glass

  const group = new THREE.Group()
  group.name = 'Opera Glass Walls'

  // Each curtain wall is a segment of a vertical cylinder (open-ended) so it curves
  // to follow the shell mouth and tucks under the overhang — no flat protruding edge.
  // The arc is centred on θ=π, which faces -Z (the harbour); the wall's front sits
  // at zFront = position.z - radius, so we offset the centre by +radius.
  const wall = (
    xCentre: number,
    zFront: number,
    radius: number,
    arc: number,
    height: number,
    yBase: number,
  ): THREE.Mesh => {
    const geo = new THREE.CylinderGeometry(
      radius,
      radius,
      height,
      24,
      1,
      true,
      Math.PI - arc / 2,
      arc,
    )
    ctx.geometries.push(geo)
    const mesh = new THREE.Mesh(geo, glass)
    mesh.position.set(xCentre, yBase + height / 2, zFront + radius)
    return mesh
  }

  // Sit on the building's harbour-facing face (front of the top tier, z ≈ -7),
  // spanning podium top up to the shell bases, tucked under the overhang.
  group.add(wall(-2, -6.7, 10, 1.6, 4.4, 1.9)) // main curtain wall under the front shells
  group.add(wall(10.4, -3.4, 3.4, 1.4, 2.8, 1.9)) // restaurant mouth
  return group
}

export interface OperaHouseModelOptions {
  /** World-space footprint scale; 1 keeps the ~46-unit-wide preview size. */
  readonly scale?: number
}

export function createOperaHouseModel(options: OperaHouseModelOptions = {}): OperaHouseModel {
  const ctx: Ctx = {
    geometries: [],
    materials: [],
    textures: [],
    mats: {},
    shellGeometry: null,
  }

  const group = new THREE.Group()
  group.name = 'Sydney Opera House'

  const podium = buildPodium(ctx)
  const shells = buildShells(ctx)
  shells.position.y = 5.2
  const glass = buildGlass(ctx)

  group.add(podium, glass, shells)

  if (options.scale && options.scale !== 1) group.scale.setScalar(options.scale)

  group.userData.sculptRuntime = {
    nodes: { podium, shells, glass },
    materials: ctx.mats,
  }

  let disposed = false
  return {
    group,
    dispose() {
      if (disposed) return
      disposed = true
      ctx.geometries.forEach((geo) => geo.dispose())
      ctx.materials.forEach((mat) => mat.dispose())
      ctx.textures.forEach((tex) => tex.dispose())
      group.removeFromParent()
      group.clear()
    },
  }
}
