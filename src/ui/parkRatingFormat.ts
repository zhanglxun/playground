import { PARK_RATING_MAX_STAR } from '../domain/progression/ParkRating'

/** 星级行：★ 已达成，☆ 未达成。HUD 胶囊与星级页共用。 */
export function formatStars(stars: number): string {
  const earned = Math.max(0, Math.min(PARK_RATING_MAX_STAR, stars))
  return '★'.repeat(earned) + '☆'.repeat(PARK_RATING_MAX_STAR - earned)
}
