import { MECHA_ROBOTS, toyById, type CarBody, type DinoKind, type MechaRobot, type SpaceKind, type ToyPalette } from '../themes/coralArchipelago/blindBox/toyCatalog'

/** 和鱼的 FishIcon 一样，从玩具目录读取造型和配色绘制 SVG。 */
export function ToyIcon({ id }: { id: string }) {
  const toy = toyById(id)
  const robot = MECHA_ROBOTS.find((item) => item.id === id)
  return (
    <svg className="toy-thumbnail" viewBox="0 0 96 64" aria-hidden="true" data-toy-icon={id}>
      {toy?.car && <CarIcon body={toy.car.body} palette={toy.palette} />}
      {toy?.dino && <DinoIcon kind={toy.dino.kind} palette={toy.palette} />}
      {toy?.space && <SpaceIcon kind={toy.space.kind} palette={toy.palette} />}
      {robot && <RobotIcon robot={robot} />}
    </svg>
  )
}

const CAR_OUTLINES: Record<CarBody, string> = {
  sports: 'M9 39 L12 31 Q17 28 28 27 L38 18 Q43 14 55 15 L66 16 L76 26 L85 29 Q89 31 89 39 L86 44 H12 Z',
  offroad: 'M9 39 L10 26 L30 25 L33 13 L65 13 L70 25 L85 27 L88 39 L85 44 H12 Z',
  formula: 'M5 40 L17 37 L22 30 L36 30 L41 23 L54 23 L59 30 L71 33 L91 36 L91 41 H5 Z',
  rally: 'M8 39 L11 28 L28 26 L36 15 L63 15 L72 26 L84 29 L88 39 L85 44 H11 Z',
  pickup: 'M8 36 L11 28 L34 27 L38 16 L63 16 L70 29 L85 31 L88 38 L86 43 H10 Z',
  hotrod: 'M8 39 L12 33 L25 32 L29 18 L48 18 L53 31 L83 31 L88 37 L88 42 H9 Z',
  buggy: 'M9 38 L15 31 L31 30 L36 15 H59 L66 30 L79 31 L87 38 L85 43 H11 Z',
}
function CarIcon({ body, palette: p }: { body: CarBody; palette: ToyPalette }) {
  const big = body === 'pickup' || body === 'offroad' || body === 'buggy'
  return <g>
    {body === 'formula' && <path d="M8 34 H25 V30 H8 Z M72 29 H91 V25 H72 Z" fill={p.secondary} />}
    <path d={CAR_OUTLINES[body]} fill={p.primary} />
    {body !== 'formula' && <path d={body === 'hotrod' ? 'M31 20 H46 L49 30 H29 Z' : body === 'buggy' ? 'M38 17 H57 L63 29 H35 Z' : body === 'pickup' ? 'M40 18 H61 L67 27 H37 Z' : 'M39 18 H62 L69 27 H32 Z'} fill="#9bd4df" />}
    {body === 'sports' || body === 'rally' ? <path d="M14 28 V21 H27 V24 H18 V28" fill={p.secondary} /> : null}
    {body === 'pickup' && <path d="M12 30 H33 V34 H12 Z" fill={p.secondary} />}
    {body === 'hotrod' && <path d="M55 27 H70 V32 H55 Z M59 23 V27 M65 23 V27" fill={p.accent} stroke={p.accent} strokeWidth="2" />}
    {body === 'buggy' && <path d="M35 30 L37 15 H59 L66 30 M47 16 V30" fill="none" stroke="#253740" strokeWidth="2" />}
    {body === 'rally' && <g fill="#fff5c9"><circle cx="79" cy="29" r="2.5"/><circle cx="85" cy="30" r="2.5"/></g>}
    <path d="M45 35 H68" stroke={p.secondary} strokeWidth="3" />
    {[26, 72].map((x) => <g key={x}><circle cx={x} cy="42" r={big ? 9 : 7} fill="#53636a"/><circle cx={x} cy="42" r={big ? 4 : 3} fill={p.accent} /></g>)}
    <rect x="82" y="32" width="5" height="3" rx="1" fill="#fff4b1" />
  </g>
}

const DINO_OUTLINES: Record<DinoKind, string> = {
  trex: 'M7 39 Q18 40 27 32 Q32 24 47 25 L55 20 L56 11 Q58 7 65 7 H78 Q83 8 83 13 V21 H70 L69 24 L62 26 Q59 33 53 36 L54 49 H48 L44 39 L39 39 L37 49 H30 L31 37 Q20 40 7 39 Z',
  triceratops: 'M5 37 Q15 38 21 31 Q27 23 44 24 L58 25 L62 18 L72 22 L79 26 L88 25 L81 30 L85 33 L76 34 Q73 39 67 39 L67 48 H60 L58 39 H38 L37 48 H30 L29 38 Q18 41 5 37 Z',
  stegosaurus: 'M5 38 Q17 38 23 31 Q32 23 51 26 L66 30 L77 28 L85 31 L84 36 L75 37 L69 36 L67 48 H61 L60 39 H39 L37 48 H30 L29 38 Q17 41 5 38 Z',
  brachiosaurus: 'M5 39 Q16 39 24 31 Q34 23 52 26 L58 29 Q61 23 62 13 Q62 7 68 6 L77 7 L79 12 L70 14 Q69 24 66 33 L67 48 H60 L58 38 H39 L37 48 H30 L29 38 Q17 41 5 39 Z',
  pterosaur: 'M7 36 Q23 30 36 20 L43 29 L49 23 L62 24 L69 17 L87 20 L71 24 L64 29 L57 31 L54 39 L50 35 L46 40 L43 33 L35 33 Q23 35 7 36 Z',
  raptor: 'M4 37 Q16 38 31 30 Q37 25 51 26 L60 21 L62 14 Q64 11 72 11 H80 L83 16 L75 19 H69 L65 26 Q61 33 55 35 L57 48 H50 L46 39 L40 39 L38 48 H32 L33 35 Q20 39 4 37 Z',
  ankylosaurus: 'M7 38 L18 34 Q21 24 42 23 Q59 23 67 29 L77 28 L84 31 L84 36 L76 37 L69 36 L67 48 H61 L60 39 H40 L38 48 H31 L29 38 L18 39 L10 43 L5 41 Z',
  spinosaurus: 'M4 38 Q18 39 29 31 Q34 26 42 25 L47 12 L57 11 L62 25 L67 22 L70 15 L81 15 L88 18 L86 22 L75 23 L70 28 Q64 35 56 36 L57 48 H51 L47 39 L40 39 L38 48 H32 L33 36 Q18 40 4 38 Z',
  parasaurolophus: 'M5 38 Q17 39 29 31 Q34 25 51 25 L60 21 L61 13 Q62 8 68 8 L80 12 L84 16 L72 15 L70 21 L66 26 Q61 34 55 36 L56 48 H50 L46 39 L40 39 L38 48 H31 L32 36 Q18 40 5 38 Z',
  baby: 'M24 43 Q24 31 35 29 L36 17 Q38 8 48 8 Q59 8 60 17 L65 20 L61 24 L59 29 Q69 33 70 43 Z',
}
function DinoIcon({ kind, palette: p }: { kind: DinoKind; palette: ToyPalette }) {
  return <g>
    {kind === 'stegosaurus' && <path d="M24 31 L27 21 L32 26 L36 17 L41 24 L46 15 L51 25 L56 19 L61 28" fill={p.secondary} stroke={p.primary} strokeWidth="1" />}
    {kind === 'triceratops' && <path d="M57 27 L57 14 Q65 12 69 23 M74 23 L78 15 L78 25 M80 27 L89 22 L83 30" fill={p.secondary} stroke={p.accent} strokeWidth="2" />}
    {kind === 'spinosaurus' && <path d="M39 27 L46 12 L57 11 L63 27 Z" fill={p.secondary} />}
    <path d={DINO_OUTLINES[kind]} fill={p.primary} />
    {kind === 'ankylosaurus' && <path d="M23 30 Q41 22 62 29 M27 27 L31 32 M36 25 L40 31 M46 25 L49 31 M55 27 L57 32" fill="none" stroke={p.secondary} strokeWidth="3" strokeLinecap="round" />}
    {kind === 'spinosaurus' && <path d="M42 25 L48 14 H56 L60 26 Z" fill={p.secondary} />}
    {kind === 'pterosaur' && <path d="M11 35 L36 20 L46 32 L37 30 Z" fill={p.secondary} />}
    {kind === 'parasaurolophus' && <path d="M66 10 Q77 5 83 6 L80 10 L70 15" fill={p.secondary} />}
    {kind === 'baby' && <path d="M23 37 L30 32 L36 37 L42 32 L49 37 L55 32 L62 37 L70 33 Q72 48 65 51 H31 Q24 48 23 37 Z" fill="#f6f0de" stroke="#d4c9ab" strokeWidth="1" />}
    <circle cx={kind === 'baby' ? 53 : kind === 'brachiosaurus' ? 73 : kind === 'pterosaur' ? 68 : kind === 'triceratops' ? 75 : 72} cy={kind === 'baby' ? 18 : kind === 'brachiosaurus' ? 10 : kind === 'pterosaur' ? 21 : kind === 'triceratops' ? 28 : kind === 'trex' ? 13 : kind === 'stegosaurus' || kind === 'ankylosaurus' ? 32 : 17} r="1.6" fill="#24332e" />
  </g>
}
function RobotIcon({ robot }: { robot: MechaRobot }) {
  const p = robot.palette, form = robot.vehicleForm, id = robot.id
  const eye = id === 'mecha-9' ? p.trim : id === 'mecha-18' ? p.trim : robot.faction === 'autobot' ? '#7ad6ff' : '#f45050'
  const headColor =
    form === 'truck' || form === 'jet' || form === 'muscle-car'
      ? (id === 'mecha-7' || id === 'mecha-10' ? p.primary : p.secondary)
      : id === 'mecha-12' || id === 'mecha-13' || id === 'mecha-16'
        ? p.secondary
        : id === 'mecha-15' || id === 'mecha-18' || id === 'mecha-21'
          ? p.accent
          : id === 'mecha-17' || id === 'mecha-20'
            ? p.trim
            : p.primary
  const legColor =
    id === 'mecha-15' || id === 'mecha-21'
      ? p.accent
      : id === 'mecha-17' || id === 'mecha-20'
        ? p.trim
        : id === 'mecha-10' || id === 'mecha-11' || id === 'mecha-13' || id === 'mecha-14' || id === 'mecha-16' || id === 'mecha-19'
          ? p.primary
          : p.secondary
  const armUpper = id === 'mecha-13' ? p.secondary : p.primary
  const armLower =
    id === 'mecha-12'
      ? p.accent
      : id === 'mecha-13' || id === 'mecha-15' || id === 'mecha-17' || id === 'mecha-19' || id === 'mecha-21'
        ? p.primary
        : p.secondary
  return <g>
    {/* Back kibble: wings, spoilers, rotors, cannons, dino frills */}
    {form === 'jet' && <path d="M30 24 L11 15 L18 32 L30 36 M66 24 L85 15 L78 32 L66 36" fill={id === 'mecha-8' ? p.primary : p.secondary} />}
    {id === 'mecha-8' && <path d="M14 19 L28 26 M82 19 L68 26" stroke={p.trim} strokeWidth="2.5" />}
    {form === 'jet' && (id === 'mecha-7' || id === 'mecha-8') && <path d="M34 21 V13 H39 V21 M57 21 V13 H62 V21" fill={p.secondary} />}
    {form === 'tank' && <path d="M73 31 H90 V36 H73 Z" fill={p.accent} />}
    {form === 'cassette' && <path d="M27 24 V13 H33 V25" fill={p.accent} />}
    {form === 'truck' && <path d="M28 26 V12 M68 26 V12" stroke={p.accent} strokeWidth="3" />}
    {form === 'muscle-car' && <path d="M31 24 L13 13 L19 29 L31 33 M65 24 L83 13 L77 29 L65 33" fill={p.primary} stroke={p.secondary} strokeWidth="1" />}
    {form === 'helicopter' && <path d="M22 10 L74 36 M74 10 L22 36" stroke={p.secondary} strokeWidth="3.5" strokeLinecap="round" />}
    {form === 'helicopter' && <path d="M22 10 L27 12.5 M74 10 L69 12.5" stroke={p.trim} strokeWidth="3.5" />}
    {form === 'sports-car' && <path d="M25 22 V12 H31 V22" fill={p.accent} />}
    {form === 'super-car' && <path d="M32 21 V11 H38 V21 M58 21 V11 H64 V21" fill={p.accent} />}
    {form === 'mecha-trex' && <path d="M31 23 L13 14 L18 33 L31 34 M65 23 L83 14 L78 33 L65 34" fill={p.primary} stroke={p.secondary} strokeWidth="1.2" />}
    {form === 'heavy-jet' && <>
      <path d="M30 25 L13 19 L17 34 L30 35 M66 25 L83 19 L79 34 L66 35" fill={p.primary} />
      <rect x="27" y="7" width="4" height="17" fill={p.accent} />
    </>}
    {form === 'future-truck' && <path d="M34 24 L15 9 L24 28 L34 31 M62 24 L81 9 L72 28 L62 31" fill={p.accent} />}
    {form === 'gorilla' && <path d="M29 22 V13 H34 V22 M62 22 V13 H67 V22" fill={p.secondary} />}
    {form === 'space-jet' && <>
      <path d="M32 23 L8 15 L15 34 L32 35 M64 23 L88 15 L81 34 L64 35" fill={p.primary} stroke={p.secondary} strokeWidth="1.5" />
      <rect x="33" y="10" width="6" height="13" fill={p.secondary} />
      <rect x="57" y="10" width="6" height="13" fill={p.secondary} />
    </>}
    {form === 'mecha-triceratops' && <path d="M32 22 L28 7 L38 4 L48 6 L58 4 L68 7 L64 22 Z" fill={p.primary} stroke={p.accent} strokeWidth="1.8" />}
    {form === 'mecha-bronto' && <path d="M31 23 L10 16 L16 36 L31 36 M65 23 L86 16 L80 36 L65 36" fill={p.primary} stroke={p.secondary} strokeWidth="1.5" />}

    {/* Head */}
    <path d="M38 18 V8 H58 V18 L62 21 H34 Z" fill={headColor} />
    {id === 'mecha-9' ? (
      <>
        <path d="M37 13 V5 H40 V13 M56 13 V5 H59 V13" fill={p.primary} />
        <rect x="41" y="10" width="14" height="7" fill="#1d222c" />
        <circle cx="48" cy="13.5" r="2.6" fill={p.trim} />
      </>
    ) : (
      <>
        <path d="M41 11 H55 V17 H41 Z" fill={id === 'mecha-10' ? p.secondary : id === 'mecha-17' || id === 'mecha-18' || id === 'mecha-19' || id === 'mecha-20' || id === 'mecha-21' || id === 'mecha-15' || id === 'mecha-16' ? '#c5cdd4' : p.accent} />
        <path d="M42 12.5 H54" stroke={eye} strokeWidth="2.2" />
      </>
    )}
    {(form === 'truck' || form === 'jet' || form === 'cassette' || form === 'gorilla' || form === 'space-jet') && (
      <path d="M38 10 V4 H41 V10 M55 10 V4 H58 V10" fill={id === 'mecha-19' ? p.secondary : headColor} />
    )}
    {form === 'super-car' && <path d="M36 16 L34 4 L40 9 V16 M60 16 L62 4 L56 9 V16" fill={p.primary} />}
    {form === 'hatchback' && <path d="M38 11 L30 5 L34 13 M58 11 L66 5 L62 13" fill={p.primary} stroke={p.accent} strokeWidth="1" />}
    {form === 'muscle-car' && <path d="M39 9 L35 3 L43 8 M57 9 L61 3 L53 8" fill={p.primary} />}

    {/* Torso */}
    <path d="M34 21 H62 V40 H34 Z" fill={id === 'mecha-15' || id === 'mecha-16' || id === 'mecha-20' || id === 'mecha-21' ? p.secondary : p.primary} />
    {form === 'cassette' ? (
      <g><rect x="39" y="25" width="18" height="10" fill={p.accent} /><circle cx="44" cy="30" r="2" fill="#263039" /><circle cx="52" cy="30" r="2" fill="#263039" /></g>
    ) : form === 'jet' ? (
      <path d="M40 24 H56 L48 35 Z" fill={p.trim} />
    ) : form === 'tank' ? (
      <path d="M39 25 H57 V34 H39 Z M41 28 H55 M41 31 H55" fill={p.accent} stroke={p.secondary} />
    ) : form === 'laser-cannon' ? (
      <path d="M38 24 H58 L55 34 H41 Z" fill={p.secondary} stroke={p.accent} strokeWidth="1.2" />
    ) : form === 'future-truck' ? (
      <path d="M38 35 L43 24 L48 31 L53 24 L58 35 Z" fill={p.accent} />
    ) : form === 'mecha-trex' ? (
      <rect x="40" y="24" width="16" height="10" fill={p.primary} stroke={p.accent} strokeWidth="1" />
    ) : form === 'heavy-jet' ? (
      <rect x="40" y="24" width="16" height="11" fill={p.primary} />
    ) : form === 'gorilla' ? (
      <g fill={p.secondary}><rect x="37" y="23" width="9" height="9" /><rect x="50" y="23" width="9" height="9" /></g>
    ) : form === 'space-jet' ? (
      <g><rect x="37" y="23" width="22" height="10" fill={p.secondary} /><rect x="44" y="24" width="8" height="8" fill={p.trim} /></g>
    ) : form === 'mecha-bronto' ? (
      <rect x="36" y="33" width="24" height="7" fill={p.trim} />
    ) : (
      <g fill="#8fd3ff"><rect x="37" y="24" width="9" height="8" /><rect x="50" y="24" width="9" height="8" /></g>
    )}

    {/* Arms + weapons */}
    <path d="M23 23 H34 V33 H31 V45 H24 Z M62 23 H73 V45 H66 V33 H62 Z" fill={armUpper} />
    <path d="M24 35 H31 V43 H24 Z M65 35 H72 V43 H65 Z" fill={armLower} />
    {id === 'mecha-9' && <rect x="66" y="37" width="6" height="12" fill={p.secondary} stroke={p.trim} strokeWidth="1" />}
    {(id === 'mecha-7' || id === 'mecha-8') && <path d="M21 27 V40 M75 27 V40" stroke={p.accent} strokeWidth="2.5" />}
    {form === 'hatchback' && <rect x="17" y="31" width="7" height="14" fill={p.accent} />}
    {form === 'mecha-trex' && <path d="M21 44 L17 26 L23 28 L25 44 Z" fill={p.trim} />}
    {form === 'future-truck' && <path d="M22 33 V44 M74 33 V44" stroke="#dce2e8" strokeWidth="2.5" />}
    {form === 'gorilla' && <path d="M21 38 L17 48 M75 38 L79 48" stroke="#dce2e8" strokeWidth="2" />}

    {/* Legs */}
    <path d="M36 40 H60 V45 H36 Z M36 45 H47 V57 H36 Z M49 45 H60 V57 H49 Z" fill={legColor} />
    <path d="M35 56 H47 V60 H33 Z M49 56 H61 L63 60 H49 Z" fill="#263039" />
    {form === 'ambulance' && <path d="M48 25 V33 M44 29 H52" stroke="#d42a2a" strokeWidth="2" />}
  </g>
}

function SpaceIcon({ kind, palette: p }: { kind: SpaceKind; palette: ToyPalette }) {
  return <g>
    {kind === 'rocket' || kind === 'heavy' ? <g>
      {kind === 'heavy' && <path d="M26 54 V30 L31 20 L36 30 V54 Z M60 54 V30 L65 20 L70 30 V54 Z" fill={p.secondary} />}
      <path d="M48 6 Q57 18 57 34 V50 H39 V34 Q39 18 48 6 Z" fill={p.primary} />
      <path d="M48 6 Q54 14 55 24 H41 Q42 14 48 6 Z" fill={p.accent} />
      <path d="M39 42 L30 54 H39 Z M57 42 L66 54 H57 Z" fill={p.trim} />
      <circle cx="48" cy="30" r="4" fill="#9bd4df" /><path d="M41 38 H55 V42 H41 Z" fill={p.secondary} />
      <path d="M42 50 H54 L51 58 H45 Z" fill="#2a2d33" />
    </g> : null}
    {kind === 'satellite' && <g>
      <rect x="40" y="22" width="16" height="20" rx="2" fill={p.primary} /><rect x="40" y="29" width="16" height="5" fill={p.secondary} />
      <rect x="8" y="26" width="28" height="12" fill="#2c4f9a" /><rect x="60" y="26" width="28" height="12" fill="#2c4f9a" />
      <path d="M8 32 H36 M60 32 H88 M22 26 V38 M74 26 V38" stroke="#b8c0c8" strokeWidth="1" />
      <path d="M48 22 V12" stroke="#b8c0c8" strokeWidth="2" /><circle cx="48" cy="11" r="3" fill={p.accent} />
    </g>}
    {kind === 'astronaut' && <g>
      <rect x="37" y="26" width="22" height="22" rx="4" fill="#f4f1e6" /><rect x="33" y="28" width="6" height="14" rx="3" fill="#f4f1e6" /><rect x="57" y="28" width="6" height="14" rx="3" fill="#f4f1e6" />
      <circle cx="48" cy="16" r="11" fill="#f4f1e6" /><ellipse cx="48" cy="17" rx="7" ry="6" fill="#243b55" />
      <rect x="39" y="46" width="8" height="12" fill="#f4f1e6" /><rect x="49" y="46" width="8" height="12" fill="#f4f1e6" />
      <rect x="44" y="30" width="8" height="6" fill={p.accent} />
    </g>}
    {kind === 'rover' && <g>
      <rect x="22" y="30" width="52" height="12" rx="3" fill={p.primary} /><rect x="32" y="22" width="22" height="10" rx="2" fill={p.secondary} />
      {[28, 48, 68].map((x) => <circle key={x} cx={x} cy="46" r="6" fill="#2a2d33" />)}
      <path d="M62 30 V14" stroke="#b8c0c8" strokeWidth="2" /><circle cx="62" cy="12" r="4" fill={p.accent} />
    </g>}
    {kind === 'station' && <g>
      <rect x="22" y="28" width="52" height="9" rx="3" fill={p.primary} /><rect x="42" y="14" width="12" height="36" rx="3" fill={p.accent} />
      <circle cx="48" cy="32" r="7" fill="#f4f1e6" />
      <rect x="4" y="16" width="14" height="32" fill="#2c4f9a" /><rect x="78" y="16" width="14" height="32" fill="#2c4f9a" />
      <path d="M18 32 H22 M74 32 H78" stroke="#b8c0c8" strokeWidth="2" />
    </g>}
    {kind === 'lander' && <g>
      <path d="M36 30 H60 L64 44 H32 Z" fill={p.primary} /><path d="M40 22 H56 L60 30 H36 Z" fill={p.secondary} />
      <ellipse cx="48" cy="19" rx="8" ry="5" fill="#f4f1e6" /><rect x="44" y="34" width="8" height="6" fill="#9bd4df" />
      <path d="M34 44 L24 58 M62 44 L72 58 M40 44 L36 58 M56 44 L60 58" stroke="#b8c0c8" strokeWidth="2" />
      <path d="M20 58 H30 M68 58 H78 M32 58 H40 M56 58 H64" stroke={p.accent} strokeWidth="3" />
    </g>}
  </g>
}
