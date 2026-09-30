import { PARK_RATING_MAX_STAR, PARK_RATING_REWARDS } from '../domain/progression/ParkRating'
import { formatStars } from './parkRatingFormat'
import type { ParkRatingView } from '../systems/progression/ParkRatingSystem'

const PARTS: readonly {
  key: keyof ParkRatingView['parts']
  icon: string
  label: string
  hint: string
}[] = [
  { key: 'variety', icon: '🎡', label: '设施种类', hint: '多建几种不同的设施' },
  { key: 'zones', icon: '🧩', label: '主题区', hint: '把主题装饰摆成完整的主题区' },
  { key: 'happiness', icon: '😊', label: '游客心情', hint: '让游客玩得开心，口碑要持续一阵子' },
]

/**
 * 乐园星级认证页：星级、下一星的提示与三项分数条。
 *
 * 纯展示。评分与阈值在 `domain/progression/ParkRating.ts`；星级只升不降，
 * 所以这里显示的星数是"已达成"，分数条可以回落，星星不会。
 */
export function ParkRatingCard({ rating }: { rating: ParkRatingView }) {
  const nextReward = rating.stars < PARK_RATING_MAX_STAR ? PARK_RATING_REWARDS[rating.stars] : null
  return (
    <div className="park-rating-card" aria-label="乐园星级认证">
      <div className="park-rating-stars" aria-label={`${rating.stars} 星`}>
        {formatStars(rating.stars)}
      </div>
      <p className="park-rating-next">
        {nextReward
          ? `再提升一点就能升到 ${rating.stars + 1} 星，奖励 ⭐×${nextReward.happyStars}`
          : '满星乐园！你已经拿到了最高认证 🎉'}
      </p>
      <ul className="park-rating-parts">
        {PARTS.map((part) => {
          const value = rating.parts[part.key]
          return (
            <li key={part.key}>
              <span className="park-rating-part-label">
                {part.icon} {part.label}
              </span>
              <span
                className="park-rating-bar"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(value * 100)}
                aria-label={part.label}
              >
                <span style={{ width: `${Math.round(value * 100)}%` }} />
              </span>
              <small>{part.hint}</small>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
