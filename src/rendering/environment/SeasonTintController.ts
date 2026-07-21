import * as THREE from 'three'

import type { Season, WeatherPalette } from '../../domain/weather/Weather'

export class SeasonTintController {
  private readonly baseColors: THREE.Color[]
  private lastSeason: Season | null = null

  constructor(
    private readonly materials: readonly THREE.MeshStandardMaterial[],
    private readonly palette: WeatherPalette,
  ) {
    this.baseColors = materials.map((material) => material.color.clone())
  }

  update(season: Season): void {
    if (season === this.lastSeason) return
    this.lastSeason = season
    const tint = this.palette.seasonTint?.[season]
    if (tint === undefined) return
    const tintColor = new THREE.Color(tint)
    this.materials.forEach((material, index) => {
      const baseColor = this.baseColors[index]
      if (!baseColor) return
      material.color.copy(baseColor).multiply(tintColor)
    })
  }

  /** Restores every tracked material to the pristine color captured at construction. */
  dispose(): void {
    this.materials.forEach((material, index) => {
      const baseColor = this.baseColors[index]
      if (!baseColor) return
      material.color.copy(baseColor)
    })
  }
}
