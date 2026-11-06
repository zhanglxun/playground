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
  if (look.body === 'lobster' || look.body === 'king-crab') {
    const crab = look.body === 'king-crab'
    return <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
      {[-1, 1].map((side) => <g key={side} transform={side < 0 ? 'translate(72 0) scale(-1 1)' : undefined}>
        {[0,1,2,3].map((i) => <path key={i} d={`M42 ${14+i*3} L${50+i*2} ${9+i*3} L${56+i*2} ${14+i*3}`} fill="none" stroke={look.color} strokeWidth="2.5" strokeLinecap="round" />)}
        <path d="M43 15 Q53 6 59 10 L62 6 M59 10 L65 12" fill="none" stroke={look.color} strokeWidth="4" strokeLinecap="round" />
      </g>)}
      <ellipse cx="36" cy="20" rx={crab ? 13 : 8} ry={crab ? 9 : 13} fill={look.color}/>
      {!crab && <><path d="M31 29 L28 36 L36 33 L44 36 L41 29" fill={look.accent}/><path d="M33 8 L24 1 M39 8 L48 1" stroke={look.accent} fill="none" /></>}
      <circle cx="32" cy="14" r="1.5" fill="#202a2b"/><circle cx="40" cy="14" r="1.5" fill="#202a2b"/>
    </svg>
  }
  if (look.body === 'box-jelly' || look.body === 'siphonophore') {
    return <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
      {look.body === 'box-jelly' ? <><path d="M24 7 Q36 2 48 7 L50 21 Q36 25 22 21 Z" fill={look.color} stroke={look.accent} strokeWidth="2"/>{[25,30,42,47].map((x) => <path key={x} d={`M${x} 21 Q${x+3} 30 ${x} 39`} stroke={look.tail} fill="none"/>)}</> : <>{Array.from({length: 7},(_,i)=><g key={i}><ellipse cx="36" cy={5+i*4} rx={7-i*0.4} ry="3" fill={look.color}/><path d={`M30 ${5+i*4} l-7 6 M42 ${5+i*4} l7 6`} stroke={look.tail} fill="none"/></g>)}</>}
    </svg>
  }
  if (look.body === 'oarfish' || look.body === 'gulper-eel') {
    return <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
      {look.body === 'oarfish' ? <><path d="M5 20 Q14 12 27 15 Q48 17 67 22 Q45 25 25 23 Q12 25 5 20" fill={look.color}/><path d="M8 16 L12 4 L15 14 L19 9 L22 15 Q42 13 62 19" fill="none" stroke={look.tail} strokeWidth="2"/></> : <><path d="M8 14 Q17 10 29 17 Q45 20 68 29 Q42 25 26 24 Q15 31 8 26 Q22 22 26 20 Q18 15 8 14" fill={look.color}/><path d="M9 14 L26 20 L9 26" fill="none" stroke={look.accent} strokeWidth="2"/></>}
      <circle cx="19" cy="17" r="1.5" fill="#202a2b"/>
    </svg>
  }
  // 钓上来的怪东西（规划 1.13.0 T6）：漂流瓶、旧靴子、小宝箱。
  if (look.shape === 'bottle')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        <rect x="8" y="12" width="38" height="17" rx="7" fill={look.color} />
        <rect x="44" y="15.5" width="12" height="10" rx="3" fill={look.color} />
        <rect x="55" y="16.5" width="7" height="8" rx="2" fill="#a9784a" />
        <rect x="14" y="16" width="24" height="9" rx="3" fill={look.accent} opacity="0.9" />
        <rect x="12" y="14" width="30" height="3" rx="1.5" fill="#ffffff" opacity="0.35" />
      </svg>
    )
  if (look.shape === 'boot')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        <path d="M18 4 h16 v20 q16 0 22 6 v4 h-40 z" fill={look.color} />
        <rect x="14" y="33" width="44" height="4" rx="1.5" fill={look.accent} />
        <rect x="16" y="2" width="20" height="4" rx="2" fill="#4f3622" />
      </svg>
    )
  if (look.shape === 'chest')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        <path d="M14 18 q0 -12 22 -12 q22 0 22 12 z" fill="#a8743f" />
        <rect x="14" y="18" width="44" height="18" rx="2" fill={look.color} />
        <rect x="24" y="6" width="4" height="30" fill={look.accent} />
        <rect x="44" y="6" width="4" height="30" fill={look.accent} />
        <rect x="33" y="16" width="6" height="7" rx="1.5" fill="#f0cf6a" />
      </svg>
    )
  // 小收藏（内容扩充 3）：贝壳、海玻璃、海星……颜色取自 `look`。
  if (look.shape === 'cowrie')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        <ellipse cx="36" cy="21" rx="17" ry="12" fill={look.color} />
        <path d="M22 26 Q36 31 50 26" stroke="#4a3426" strokeWidth="1.6" fill="none" />
        {[
          [30, 15],
          [38, 13],
          [44, 18],
          [33, 21],
        ].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="1.8" fill={look.accent} />
        ))}
        <ellipse cx="31" cy="14" rx="6" ry="2" fill="#ffffff" opacity="0.4" />
      </svg>
    )
  if (look.shape === 'scallop')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        <path d="M36 35 L16 18 Q36 -2 56 18 Z" fill={look.color} />
        {[-14, -7, 0, 7, 14].map((dx) => (
          <path key={dx} d={`M36 34 L${36 + dx * 1.3} ${10 + Math.abs(dx) * 0.4}`} stroke={look.accent} strokeWidth="1.6" />
        ))}
        <rect x="30" y="32" width="12" height="5" rx="1.5" fill={look.accent} />
      </svg>
    )
  if (look.shape === 'sea-glass')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        <path d="M20 24 Q18 12 34 11 Q52 10 53 21 Q54 31 36 31 Q22 31 20 24 Z" fill={look.color} opacity="0.9" />
        <ellipse cx="32" cy="16" rx="7" ry="2.5" fill={look.accent} opacity="0.8" />
      </svg>
    )
  if (look.shape === 'starfish')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        <path
          d="M36 3 L41 15 L54 15 L44 23 L48 36 L36 28 L24 36 L28 23 L18 15 L31 15 Z"
          fill={look.color}
          stroke={look.color}
          strokeWidth="3"
          strokeLinejoin="round"
        />
        {[
          [36, 10],
          [47, 17],
          [43, 30],
          [29, 30],
          [25, 17],
        ].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" fill={look.accent} />
        ))}
      </svg>
    )
  if (look.shape === 'urchin')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        <ellipse cx="36" cy="22" rx="16" ry="11" fill={look.color} />
        {[0, 1, 2, 3, 4].map((i) => {
          const a = (i / 5) * Math.PI * 2 - Math.PI / 2
          return (
            <g key={i}>
              {[3, 6, 9].map((r) => (
                <circle key={r} cx={36 + Math.cos(a) * r * 1.3} cy={20 + Math.sin(a) * r * 0.8} r="1.1" fill={look.accent} />
              ))}
            </g>
          )
        })}
      </svg>
    )
  if (look.shape === 'conch')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        <path d="M12 20 L44 9 Q56 20 44 31 Z" fill={look.color} />
        <path d="M22 17 L22 23 M30 14 L30 26 M38 12 L38 28" stroke={look.accent} strokeWidth="1.4" />
        <ellipse cx="49" cy="20" rx="8" ry="10" fill={look.accent} />
      </svg>
    )
  if (look.shape === 'nautilus')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        <circle cx="34" cy="20" r="15" fill={look.color} />
        {[0, 1, 2, 3].map((i) => (
          <path
            key={i}
            d={`M${26 + i * 5} 6 Q${22 + i * 5} 20 ${28 + i * 5} 33`}
            stroke={look.accent}
            strokeWidth="2.2"
            fill="none"
          />
        ))}
        <ellipse cx="47" cy="24" rx="5" ry="7" fill="#3a2a24" />
      </svg>
    )
  if (look.shape === 'coin')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        <circle cx="36" cy="20" r="15" fill={look.color} />
        <circle cx="36" cy="20" r="10" fill={look.accent} />
        <rect x="33" y="17" width="6" height="6" fill={look.color} />
      </svg>
    )
  if (look.shape === 'octopus' || look.shape === 'blue-octopus')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => {
          const x = 10 + i * 7.4
          return (
            <path
              key={i}
              d={`M${28 + i * 2.3} 23 Q${x} 40 ${x - 3} 30 Q${x - 5} 26 ${x - 7} 31`}
              stroke={look.tail ?? look.color}
              strokeWidth="3.2"
              fill="none"
              strokeLinecap="round"
            />
          )
        })}
        <ellipse cx="36" cy="16" rx="12" ry="13" fill={look.color} />
        {look.shape === 'blue-octopus' &&
          [29, 36, 43].map((x) => (
            <circle key={x} cx={x} cy="13" r="2.5" fill="none" stroke="#2374f1" strokeWidth="1.4" />
          ))}
        <ellipse cx="31" cy="20" rx="3" ry="4" fill="#f3eadb" />
        <ellipse cx="41" cy="20" rx="3" ry="4" fill="#f3eadb" />
        <circle cx="31" cy="21" r="1.6" fill="#20323a" />
        <circle cx="41" cy="21" r="1.6" fill="#20323a" />
      </svg>
    )
  if (look.shape === 'seahorse')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        <path
          d="M40 5 Q32 3 31 12 L23 16 L33 17 Q27 23 31 29 Q33 35 40 34 Q45 32 40 29"
          fill="none"
          stroke={look.color}
          strokeWidth="6"
          strokeLinecap="round"
        />
        <circle cx="34" cy="10" r="1.5" fill="#20323a" />
      </svg>
    )
  if (look.shape === 'sea-slug')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        <ellipse cx="36" cy="25" rx="24" ry="8" fill={look.color} />
        {[20, 27, 34, 41, 48].map((x) => (
          <path
            key={x}
            d={`M${x} 20 l-3 -10 l6 7`}
            stroke={look.accent}
            strokeWidth="3"
            fill="none"
          />
        ))}
        <circle cx="17" cy="24" r="1.5" fill="#20323a" />
      </svg>
    )
  if (look.shape === 'jellyfish')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        {[26, 32, 38, 44, 50].map((x, i) => (
          <path
            key={x}
            d={`M${x} 22 q${i % 2 ? 4 : -4} 6 0 10 t0 7`}
            fill="none"
            stroke={look.tail ?? look.color}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        ))}
        <path d="M17 22 C17 4 55 4 55 22 Q36 27 17 22 Z" fill={look.color} stroke={look.tail ?? look.accent} strokeWidth="2" />
        <ellipse cx="36" cy="14" rx="9" ry="3.4" fill={look.accent} opacity="0.7" />
      </svg>
    )
  if (look.shape === 'cuttlefish')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        <ellipse
          cx="39"
          cy="20"
          rx="20"
          ry="11"
          fill={look.color}
          stroke={look.accent}
          strokeWidth="2"
        />
        {[13, 18, 23, 28].map((y) => (
          <path
            key={y}
            d={`M22 ${y} Q12 ${y} 7 ${y - 2}`}
            fill="none"
            stroke={look.color}
            strokeWidth="2.5"
          />
        ))}
        <circle cx="25" cy="17" r="2" fill="#20323a" />
      </svg>
    )
  if (look.shape === 'lamprey' || look.shape === 'garden-eel')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        <path d="M8 19 C24 9 43 12 65 23 C49 18 26 20 8 23 Z" fill={look.color} />
        <circle cx="14" cy="18" r="1.6" fill="#20323a" />
        {Array.from({ length: 7 }, (_, i) => (
          <circle key={i} cx={20 + i * 4} cy="19" r="1" fill={look.accent} />
        ))}
      </svg>
    )
  if (look.shape === 'shark' || look.shape === 'blue-shark')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        <path
          d="M8 17 Q9 10 25 12 L36 13 L40 4 L43 15 Q51 18 59 20 L68 8 L65 22 L69 30 L59 25 Q48 26 39 26 L33 35 L29 26 Q12 26 8 22 Z"
          fill={look.color}
        />
        <path d="M9 22 Q24 28 57 24 Q35 29 12 26 Z" fill="#d2e1d6" />
        {look.shape === 'shark' &&
          [15, 22, 29, 36, 43, 50].map((x, i) => (
            <g key={x}>
              <circle cx={x} cy={16 + i * 0.5} r="1" fill={look.accent} />
              <circle cx={x + 2} cy="22" r="0.8" fill={look.accent} />
            </g>
          ))}
        <circle cx="12" cy="18" r="1.2" fill="#21343c" />
      </svg>
    )
  if (look.shape === 'lantern')
    return (
      <svg className={className} viewBox="0 0 72 40" aria-hidden="true">
        <path d="M39 14 Q35 -2 21 5 L19 11" stroke={look.color} strokeWidth="2" fill="none" />
        <circle cx="19" cy="10" r="4.2" fill="#ffe795" />
        <path d="M48 26 L62 16 L58 26 L62 35 Z" fill={look.tail ?? look.color} />
        <ellipse cx="34" cy="25" rx="17" ry="12" fill={look.color} />
        <path d="M19 23 L28 26 L19 30 Z" fill="#24313a" />
        <circle cx="26" cy="20" r="2.4" fill="#f5eddf" />
        <circle cx="26" cy="20" r="1.3" fill="#182a31" />
      </svg>
    )
  if (look.shape === 'ray') return <RayIcon look={look} className={className} />
  if (look.shape === 'disc') return <DiscIcon look={look} className={className} />
  const [length, height] = look.proportions
  // 体长 44 × length、体高 13 × height，居中放在 72 × 40 里，鼻尖朝左。
  const half = Math.min(17, 6.5 * height)
  const len = Math.min(48, 44 * length)
  const nose = 36 - len / 2,
    tailRoot = 36 + len / 2
  const body = `M${nose} 20 C${nose + len * 0.25} ${20 - half * 1.5} ${tailRoot - len * 0.25} ${20 - half * 1.2} ${tailRoot} 20 C${tailRoot - len * 0.25} ${20 + half * 1.2} ${nose + len * 0.25} ${20 + half * 1.5} ${nose} 20 Z`
  const tail = ['tuna', 'bluefin', 'yellowfin'].includes(look.shape)
    ? `M${tailRoot - 2} 20 L${tailRoot + 11} 4 L${tailRoot + 5} 20 L${tailRoot + 11} 36 Z`
    : `M${tailRoot - 2} 20 L${tailRoot + 10} ${20 - half * 0.9 - 3} L${tailRoot + 6} 20 L${tailRoot + 10} ${20 + half * 0.9 + 3} Z`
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
      {(look.shape === 'salmon' || look.shape === 'cod') && (
        <path
          d={`M38 ${20 - half} l5 -5 l4 7 M48 ${20 - half * 0.7} l3 -4 l3 5`}
          fill={look.accent}
        />
      )}
      {['tuna', 'bluefin', 'yellowfin'].includes(look.shape) && (
        <path d="M42 11 L46 5 L49 13 M48 13 L51 9 L53 15 M53 16 L56 13 L58 18" fill={look.tail} />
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
