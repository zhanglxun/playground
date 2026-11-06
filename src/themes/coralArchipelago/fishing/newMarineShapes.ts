import {
  builder,
  ellipsoid,
  finish,
  solidFin,
  taperedTube,
  tube,
  triangle,
  PART_BODY,
  PART_TAIL,
} from './fishGeometryKit'

/** Individual silhouettes for the collectible ocean animals; coordinates follow the fish preview convention. */
export function newMarineGeometry(variant: string) {
  const b = builder()
  if (variant === 'lobster') {
    ellipsoid(b, [0, 0, 0.1], [0.19, 0.14, 0.29], PART_BODY)
    for (let i = 0; i < 5; i++)
      ellipsoid(
        b,
        [0, -0.01, -0.18 - i * 0.085],
        [0.16 - i * 0.018, 0.11 - i * 0.01, 0.075],
        PART_BODY,
      )
    for (const side of [-1, 1]) {
      solidFin(
        b,
        [0, -0.01, -0.53],
        [side * 0.18, 0, -0.68],
        [side * 0.04, 0, -0.7],
        PART_TAIL,
        [0, -0.01, -0.53],
      )
      for (let i = 0; i < 4; i++) {
        const z = 0.15 - i * 0.095
        tube(b, [side * 0.15, -0.05, z], [side * 0.31, -0.1, z - 0.07], 0.022, PART_BODY)
        taperedTube(
          b,
          [side * 0.31, -0.1, z - 0.07],
          [side * 0.37, -0.2, z - 0.17],
          0.02,
          0.008,
          PART_BODY,
        )
      }
      tube(b, [side * 0.16, 0, 0.24], [side * 0.32, 0.01, 0.36], 0.045, PART_BODY)
      ellipsoid(b, [side * 0.38, 0.01, 0.43], [0.12, 0.08, 0.16], PART_BODY)
      taperedTube(b, [side * 0.35, 0.01, 0.5], [side * 0.31, 0.01, 0.63], 0.035, 0.006, PART_BODY)
      taperedTube(b, [side * 0.43, 0.01, 0.5], [side * 0.4, 0.01, 0.61], 0.035, 0.006, PART_BODY)
      taperedTube(b, [side * 0.08, 0.08, 0.35], [side * 0.32, 0.13, 0.85], 0.012, 0.002, PART_BODY)
      ellipsoid(b, [side * 0.1, 0.09, 0.33], [0.026, 0.026, 0.026], 4)
    }
  } else if (variant === 'king-crab') {
    ellipsoid(b, [0, 0, 0], [0.31, 0.13, 0.24], PART_BODY)
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const z = 0.16 - i * 0.11,
          reach = 0.5 + (3 - i) * 0.04
        tube(b, [side * 0.25, 0, z], [side * reach, 0.1, z - 0.08], 0.035, PART_BODY)
        taperedTube(
          b,
          [side * reach, 0.1, z - 0.08],
          [side * (reach + 0.22), -0.2, z - 0.2],
          0.03,
          0.009,
          PART_BODY,
        )
      }
      tube(b, [side * 0.25, -0.02, 0.15], [side * 0.42, -0.04, 0.32], 0.045, PART_BODY)
      ellipsoid(b, [side * 0.47, -0.03, 0.36], [0.1, 0.07, 0.12], PART_BODY)
      ellipsoid(b, [side * 0.13, 0.1, 0.19], [0.025, 0.025, 0.025], 4)
      for (let i = 0; i < 4; i++)
        taperedTube(
          b,
          [side * (0.08 + i * 0.05), 0.12, 0.04],
          [side * (0.08 + i * 0.05), 0.2, 0.04],
          0.018,
          0.001,
          PART_BODY,
        )
    }
  } else if (variant === 'oarfish') {
    ellipsoid(b, [0, 0, 0], [0.045, 0.18, 0.55], PART_BODY)
    for (let i = 0; i < 18; i++) {
      const z = 0.43 - i * 0.05
      solidFin(
        b,
        [0, 0.14, z],
        [0, 0.23 + 0.06 * (1 + Math.sin(i)), z - 0.035],
        [0, 0.14, z - 0.05],
        PART_TAIL,
        [0, 0.14, z],
      )
    }
    for (let i = 0; i < 3; i++)
      taperedTube(
        b,
        [0, 0.14, 0.39],
        [0, 0.47 + i * 0.045, 0.46 - i * 0.03],
        0.012,
        0.002,
        PART_TAIL,
      )
    for (const side of [-1, 1]) ellipsoid(b, [side * 0.043, 0.03, 0.39], [0.018, 0.022, 0.019], 4)
  } else if (variant === 'gulper-eel') {
    ellipsoid(b, [0, 0.02, 0.13], [0.1, 0.11, 0.32], PART_BODY)
    taperedTube(b, [0, 0, -0.12], [0, -0.06, -0.8], 0.09, 0.004, PART_BODY)
    for (const side of [-1, 1]) {
      tube(b, [side * 0.085, 0.03, 0.3], [side * 0.15, -0.14, 0.53], 0.018, PART_BODY)
      tube(b, [side * 0.15, -0.14, 0.53], [0, -0.2, 0.51], 0.018, PART_BODY)
      ellipsoid(b, [side * 0.08, 0.08, 0.29], [0.016, 0.018, 0.016], 4)
    }
  } else if (variant === 'box-jelly') {
    // Four broad, rounded sides form the cubical bell, with tentacles at its corners.
    const corners = [
      [-0.25, 0, -0.25],
      [0.25, 0, -0.25],
      [0.25, 0, 0.25],
      [-0.25, 0, 0.25],
      [-0.21, 0.4, -0.21],
      [0.21, 0.4, -0.21],
      [0.21, 0.4, 0.21],
      [-0.21, 0.4, 0.21],
    ]
    for (const [a, c, d, e] of [
      [0, 1, 5, 4],
      [1, 2, 6, 5],
      [2, 3, 7, 6],
      [3, 0, 4, 7],
      [4, 5, 6, 7],
    ] as const) {
      triangle(b, corners[a]!, corners[c]!, corners[d]!, PART_BODY)
      triangle(b, corners[a]!, corners[d]!, corners[e]!, PART_BODY)
    }
    for (const x of [-0.24, 0.24])
      for (const z of [-0.24, 0.24]) {
        for (let i = 0; i < 3; i++)
          taperedTube(
            b,
            [x, 0, z],
            [x + (i - 1) * 0.05, -0.72 + i * 0.08, z],
            0.018,
            0.003,
            PART_TAIL,
          )
      }
  } else if (variant === 'siphonophore') {
    taperedTube(b, [0, 0.38, 0], [0, -0.6, 0], 0.025, 0.01, PART_BODY)
    for (let i = 0; i < 10; i++) {
      const y = 0.3 - i * 0.09
      ellipsoid(b, [0, y, 0], [0.09 - i * 0.004, 0.055, 0.09 - i * 0.004], PART_BODY)
      for (const side of [-1, 1])
        taperedTube(
          b,
          [side * 0.06, y, 0],
          [side * (0.19 + i * 0.008), y - 0.22, 0.04],
          0.012,
          0.002,
          PART_TAIL,
        )
    }
  }
  return finish(b, true)
}
