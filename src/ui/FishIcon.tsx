import { useId } from 'react'
import type { FishLook } from '../themes/shared/boatFishing'

/**
 * 鱼的侧面图标（渔获卡片、图鉴）。读和水里模型同一份 `FishLook`：形状、身材比例、
 * 花纹、尾色、长鳍——卡片上看到的和水里游的、手里举的是同一条鱼。
 */
export function FishIcon({
  look,
  className = 'fishing-fish',
}: {
  look: FishLook
  className?: string
}) {
  const clip = useId()
  if (look.shape === 'ray') return <RayIcon look={look} className={className} />
  if (look.shape === 'disc') return <DiscIcon look={look} className={className} />
  const [length, height] = look.proportions
  // 体长 44 × length、体高 13 × height，居中放在 72 × 40 里，鼻尖朝左。
  const half = Math.min(17, 6.5 * height)
  const len = Math.min(54, 44 * length)
  const nose = 36 - len / 2,
    tailRoot = 36 + len / 2
  const body = `M${nose} 20 C${nose + len * 0.25} ${20 - half * 1.5} ${tailRoot - len * 0.25} ${20 - half * 1.2} ${tailRoot} 20 C${tailRoot - len * 0.25} ${20 + half * 1.2} ${nose + len * 0.25} ${20 + half * 1.5} ${nose} 20 Z`
  const tail = `M${tailRoot - 2} 20 L${tailRoot + 10} ${20 - half * 0.9 - 3} L${tailRoot + 6} 20 L${tailRoot + 10} ${20 + half * 0.9 + 3} Z`
  const count = look.patternCount ?? 1
  return (
    <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
      <defs>
        <clipPath id={clip}>
          <path d={body} />
        </clipPath>
      </defs>
      {look.fins === 'fan' &&
        [-0.35, -0.15, 0.05, 0.25].map((k) => (
          <path
            key={k}
            d={`M${nose + len * (0.45 + k * 0.4)} ${20 - half * 0.8} l${k * 18} ${-half - 6}`}
            stroke={look.accent}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        ))}
      {look.fins === 'filament' && (
        <path
          d={`M${nose + len * 0.45} ${20 - half} C${nose + len * 0.55} ${20 - half - 12} ${tailRoot + 4} ${20 - half - 8} ${tailRoot + 10} ${20 - half - 4}`}
          stroke="#f4f0e2"
          strokeWidth="1.4"
          fill="none"
        />
      )}
      <path d={tail} fill={look.tail ?? look.color} />
      <path d={body} fill={look.color} />
      <g clipPath={`url(#${clip})`}>
        {look.pattern === 'bands' &&
          Array.from({ length: count }, (_, i) => (
            <rect
              key={i}
              x={nose + (len * (i + 0.5)) / count - len / count / 6}
              y={0}
              width={len / count / 3}
              height={40}
              fill={look.accent}
            />
          ))}
        {look.pattern === 'back' && (
          <rect x={0} y={0} width={72} height={20 - half * 0.25} fill={look.accent} />
        )}
        {look.pattern === 'spots' &&
          Array.from({ length: count * 2 }, (_, i) => (
            <circle
              key={i}
              cx={nose + len * (0.25 + 0.55 * ((i % count) / Math.max(1, count - 1)))}
              cy={20 + (i < count ? -half * 0.4 : half * 0.4)}
              r={1.5}
              fill={look.accent}
            />
          ))}
      </g>
      {look.inflates &&
        [0, 1, 2, 3, 4, 5].map((i) => {
          const a = -Math.PI * 0.85 + i * 0.34
          const x = 36 + Math.cos(a) * len * 0.42,
            y = 20 + Math.sin(a) * half * 1.1
          return (
            <path
              key={i}
              d={`M${x} ${y} l${Math.cos(a) * 3} ${Math.sin(a) * 3}`}
              stroke={look.accent}
              strokeWidth="1.2"
            />
          )
        })}
      <circle cx={nose + len * 0.14} cy={20 - half * 0.25} r={1.9} fill="#1d2a35" />
    </svg>
  )
}

/** 蝠鲼：从上往下看的菱形大翼、两片头鳍、一根细尾。 */
function RayIcon({ look, className }: { look: FishLook; className: string }) {
  return (
    <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
      <path d="M36 32 L36 39" stroke={look.color} strokeWidth="1.4" />
      <path d="M36 6 L60 22 L50 23 L40 30 L36 31 L32 30 L22 23 L12 22 Z" fill={look.accent} />
      <path d="M36 7 L58 21.5 L49 22 L39 28 L36 29 L33 28 L23 22 L14 21.5 Z" fill={look.color} />
      <path d="M33 7 L31 2 M39 7 L41 2" stroke={look.color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

/** 翻车鲀：竖着的圆盘、又高又窄的背鳍和臀鳍、后缘一排短舵鳍。 */
function DiscIcon({ look, className }: { look: FishLook; className: string }) {
  return (
    <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
      <path d="M38 10 L44 1 L46 12 Z M38 30 L44 39 L46 28 Z" fill={look.color} />
      <ellipse cx="32" cy="20" rx="15" ry="13" fill={look.color} />
      <path d="M46 12 Q51 20 46 28" stroke={look.accent} strokeWidth="3" fill="none" />
      <ellipse cx="30" cy="23" rx="11" ry="7" fill={look.accent} opacity="0.55" />
      <circle cx="22" cy="17" r="1.9" fill="#1d2a35" />
    </svg>
  )
}
