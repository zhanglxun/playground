import * as THREE from 'three'

/**
 * 沙丘几何。
 *
 * 手法照抄 `redRockCanyon/redRockButteModel.ts`（2026-09-06 管理员指出那份建模更好，
 * 要我按它的路子来），只把"岩"换成"沙"：
 *
 * | 岩体的做法 | 沙丘的对应物 |
 * | --- | --- |
 * | 不等间距的沉积岩层 | 不等间距的等高环——脊线附近加密，那里的剪影最要紧 |
 * | `pow(1-t, 1.6)` 的山麓裙摆 | 最外一环**正好落在地表**，沙丘融进沙地而不是坐在上面 |
 * | 竖向侵蚀纹 `sin(11θ)+sin(7θ)` | 风纹：两个频率的角向起伏 |
 * | 破口顶盖 | **刃状脊线**：越往上越压扁横风向半径，顶环收成一条线而不是穹顶 |
 * | 横向岩层色 × 纵向矿脉色 | 高度分带色 × **迎风/背风系数** |
 *
 * ## 上一版为什么不行
 *
 * 上一版是 `SphereGeometry(1,16,8)` 压扁后沉进地里 55%。三个后果：完全对称所以没有
 * 风向、球面没有脊线所以没有剪影、整体一个纯色所以从游戏镜头看是**沙地上的一块浅色
 * 污渍**而不是隆起。真实沙丘的辨识特征恰恰是那三样：迎风面缓、背风面陡到休止角、
 * 中间一条锐利的脊。
 *
 * ## 参数
 *
 * `windAngle` 是**背风面朝向**（弧度，0 = +x）。同一片沙漠里的沙丘应当朝同一个方向，
 * 各自只差一点点——风向不一致会让整片背景看起来是随手撒的。
 */
export interface DuneProfile {
  /** 背风面朝向，弧度。缺省 0（+x）。 */
  windAngle?: number
  /** 顺风向的拉长倍率，缺省 1。沙丘总是顺风方向更长。 */
  elongation?: number
  /** 脊线蜿蜒幅度（占顺风半径的比例），缺省 0.08。 */
  crestMeander?: number
}

/**
 * 自下而上 9 档沙色。底部略深，脊线最亮。
 *
 * 跨度刻意小、整体也压得接近周围沙地：沙丘的立体感要来自**明暗**（迎风/背风那一乘），
 * 不是来自"比周围白一大截"。第一版调得太亮，远看是沙地上贴了几块白斑。
 */
const SAND_BANDS = [
  0xd0a668, 0xd4ac70, 0xd8b278, 0xdcb881, 0xe0be8a, 0xe3c393, 0xe6c89b, 0xe9cda3, 0xecd2ab,
]

/**
 * 等高环的高度。**刻意不等间距**：脊线附近（0.7 以上）加密，因为剪影全在那儿；
 * 底部稀疏，反正贴着地面看不出分段。
 */
const LEVELS = [0, 0.07, 0.17, 0.29, 0.42, 0.55, 0.68, 0.79, 0.88, 0.95, 1]

export function createEgyptDuneGeometry(
  length: number,
  width: number,
  height: number,
  seed = 1,
  options: DuneProfile = {},
): THREE.BufferGeometry {
  // 28 段，不是 40。
  //
  // 沙丘是背景元素，在默认机位下每座只占几十像素宽，40 段的silhouette 收益看不出来，
  // 却把埃及的三角面预算顶穿了（`egyptPerformance.test.ts` 的 30,000 上限，实测 30,617）。
  // 预算是故意设的闸门，正确做法是把用不上的细分砍掉，而不是把闸门抬高。
  // 必须是偶数——脊线缝合要把顶环对半分。
  const sides = 28
  const windAngle = options.windAngle ?? 0
  const elongation = options.elongation ?? 1
  const meander = options.crestMeander ?? 0.08

  const rings: THREE.Vector3[][] = []
  for (const t of LEVELS) {
    const ring: THREE.Vector3[] = []
    // 顺风向的收缩比横风向慢——沙丘越往上越像一条脊，而不是一个越来越小的圆。
    const alongScale = Math.pow(1 - t, 0.62)
    const acrossScale = Math.pow(1 - t, 1.5)
    // 背风侧偏移：整个截面随高度往背风方向挪，于是迎风面被拉缓、背风面被挤陡，
    // 自然形成休止角那一侧的滑落面。不用为"陡面"单独建几何。
    const leeShift = t * t * 0.52
    for (let i = 0; i < sides; i += 1) {
      const angle = (i / sides) * Math.PI * 2
      // 风纹：两个频率叠加，避免出现规则的花瓣。
      const ripple =
        1 + 0.072 * Math.sin(angle * 9 + seed) + 0.045 * Math.sin(angle * 5 - seed * 1.7)
      // 脊线蜿蜒——只在高处生效，底部保持完整轮廓。
      const crest = meander * t * t * Math.sin(angle * 3 + seed * 0.7)

      const along = (Math.cos(angle) * alongScale * ripple + leeShift + crest) * length * elongation
      const across = Math.sin(angle) * acrossScale * ripple * width
      // 局部坐标转到风向坐标系。
      ring.push(
        new THREE.Vector3(
          along * Math.cos(windAngle) - across * Math.sin(windAngle),
          height * t,
          along * Math.sin(windAngle) + across * Math.cos(windAngle),
        ),
      )
    }
    rings.push(ring)
  }

  const positions: number[] = []
  const colors: number[] = []
  const color = new THREE.Color()

  const push = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    band: number,
    sector: number,
  ) => {
    color.setHex(SAND_BANDS[Math.min(band, SAND_BANDS.length - 1)]!)
    // 第二个方向：迎风面受光、背风面在阴影里。只按高度分带的话整个沙丘正反面一样亮，
    // 剪影就消失了——这是"看起来像不像沙丘"最要紧的一乘。
    // **背风面在局部 +x（θ=0）**，因为 `leeShift` 是往 +x 推的；几何随后整体旋转了
    // `windAngle`，所以这里**不能再减一次 windAngle**——第一版减了，等于把明暗关系
    // 相对几何转了 140°，暗面落到了受光那一侧，整座沙丘于是均匀发白、剪影消失。
    const angle = (sector / sides) * Math.PI * 2
    const facing = 0.5 - 0.5 * Math.cos(angle)
    // 明暗跨度要够大。沙丘的辨识度几乎全在这一乘上：迎风缓坡受光、背风滑落面在
    // 自身阴影里，两者之间那条分界就是脊。
    // 上限压在 1.0：受光侧再乘上去就过曝成白斑了，亮度该由色带本身给。
    color.multiplyScalar(0.66 + 0.34 * facing)
    for (const p of [a, b, c]) {
      positions.push(p.x, p.y, p.z)
      colors.push(color.r, color.g, color.b)
    }
  }

  for (let r = 0; r < rings.length - 1; r += 1) {
    for (let i = 0; i < sides; i += 1) {
      const j = (i + 1) % sides
      const a = rings[r]![i]!
      const b = rings[r]![j]!
      const c = rings[r + 1]![j]!
      const d = rings[r + 1]![i]!
      push(a, d, c, r, i)
      push(a, c, b, r, i)
    }
  }

  // **脊线用缝合，不用扇形顶盖。**
  //
  // 扇形收口（所有顶点连到形心）会在脊上留下一条折痕：顶盖是按 sector 逐块着色的，
  // 与侧面的法线一平均就出现一道亮暗突变。顶环已经被 `acrossScale` 压成一条细长的
  // 沿风向的线，把它的两条半边直接缝起来，得到的就是一条真正的刃状脊。
  const top = rings[rings.length - 1]!
  const half = sides / 2
  for (let k = 0; k < half; k += 1) {
    const a0 = top[k]!
    const a1 = top[k + 1]!
    const b0 = top[(sides - k) % sides]!
    const b1 = top[(sides - k - 1) % sides]!
    // 两端各有一对重合点，缝出来是零面积三角形——跳过，别往缓冲里塞垃圾。
    if (!a0.equals(b0)) push(a0, b0, a1, SAND_BANDS.length - 1, k)
    if (!a1.equals(b1)) push(a1, b0, b1, SAND_BANDS.length - 1, k)
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  // 沙是光滑的——平滑法线 + 顶点色。`flatShading` 会把风纹变成一圈刻面，那是碎石不是沙。
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}
