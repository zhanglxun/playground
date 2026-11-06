import { MECHA_ROBOTS, toyById, type CarBody, type DinoKind, type MechaRobot, type ToyPalette } from '../themes/coralArchipelago/blindBox/toyCatalog'

/** 和鱼的 FishIcon 一样，从玩具目录读取造型和配色绘制 SVG。 */
export function ToyIcon({ id }: { id: string }) {
  const toy = toyById(id)
  const robot = MECHA_ROBOTS.find((item) => item.id === id)
  return (
    <svg className="toy-thumbnail" viewBox="0 0 96 64" aria-hidden="true" data-toy-icon={id}>
      {toy?.car && <CarIcon body={toy.car.body} palette={toy.palette} />}
      {toy?.dino && <DinoIcon kind={toy.dino.kind} palette={toy.palette} />}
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
    <path d={CAR_OUTLINES[body]} fill={p.primary} stroke="#29434a" strokeWidth="1.3" strokeLinejoin="round" />
    {body !== 'formula' && <path d={body === 'hotrod' ? 'M31 20 H46 L49 30 H29 Z' : body === 'buggy' ? 'M38 17 H57 L63 29 H35 Z' : body === 'pickup' ? 'M40 18 H61 L67 27 H37 Z' : 'M39 18 H62 L69 27 H32 Z'} fill="#9bd4df" stroke="#42626c" strokeWidth="1" />}
    {body === 'sports' || body === 'rally' ? <path d="M14 28 V21 H27 V24 H18 V28" fill={p.secondary} /> : null}
    {body === 'pickup' && <path d="M12 30 H33 V34 H12 Z" fill={p.secondary} />}
    {body === 'hotrod' && <path d="M55 27 H70 V32 H55 Z M59 23 V27 M65 23 V27" fill={p.accent} stroke={p.accent} strokeWidth="2" />}
    {body === 'buggy' && <path d="M35 30 L37 15 H59 L66 30 M47 16 V30" fill="none" stroke="#253740" strokeWidth="2" />}
    {body === 'rally' && <g fill="#fff5c9"><circle cx="79" cy="29" r="2.5"/><circle cx="85" cy="30" r="2.5"/></g>}
    <path d="M45 35 H68" stroke={p.secondary} strokeWidth="3" />
    {[26, 72].map((x) => <g key={x}><circle cx={x} cy="42" r={big ? 9 : 7} fill="#252b32"/><circle cx={x} cy="42" r={big ? 4 : 3} fill={p.accent} stroke="#c8d2d0" strokeWidth="1" /></g>)}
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
    <path d={DINO_OUTLINES[kind]} fill={p.primary} stroke="#3f6252" strokeWidth="1.2" strokeLinejoin="round" />
    {kind === 'ankylosaurus' && <path d="M23 30 Q41 22 62 29 M27 27 L31 32 M36 25 L40 31 M46 25 L49 31 M55 27 L57 32" fill="none" stroke={p.secondary} strokeWidth="3" strokeLinecap="round" />}
    {kind === 'spinosaurus' && <path d="M42 25 L48 14 H56 L60 26 Z" fill={p.secondary} />}
    {kind === 'pterosaur' && <path d="M11 35 L36 20 L46 32 L37 30 Z" fill={p.secondary} />}
    {kind === 'parasaurolophus' && <path d="M66 10 Q77 5 83 6 L80 10 L70 15" fill={p.secondary} />}
    {kind === 'baby' && <path d="M23 37 L30 32 L36 37 L42 32 L49 37 L55 32 L62 37 L70 33 Q72 48 65 51 H31 Q24 48 23 37 Z" fill="#f6f0de" stroke="#d4c9ab" strokeWidth="1" />}
    <circle cx={kind === 'baby' ? 53 : kind === 'brachiosaurus' ? 73 : kind === 'pterosaur' ? 68 : kind === 'triceratops' ? 75 : 72} cy={kind === 'baby' ? 18 : kind === 'brachiosaurus' ? 10 : kind === 'pterosaur' ? 21 : kind === 'triceratops' ? 28 : kind === 'trex' ? 13 : kind === 'stegosaurus' || kind === 'ankylosaurus' ? 32 : 17} r="1.6" fill="#24332e" />
  </g>
}
function RobotIcon({ robot }: { robot: MechaRobot }) {
  const p = robot.palette, form = robot.vehicleForm
  return <g stroke="#34434c" strokeWidth="1" strokeLinejoin="round">
    {form === 'jet' && <path d="M30 24 L11 15 L18 32 L30 36 M66 24 L85 15 L78 32 L66 36" fill={p.secondary} />}
    {form === 'tank' && <path d="M73 31 H90 V36 H73 Z" fill={p.accent} />}
    {form === 'cassette' && <path d="M27 24 V13 H33 V25" fill={p.accent} />}
    {form === 'truck' && <path d="M28 26 V12 M68 26 V12" stroke={p.accent} strokeWidth="3" />}
    <path d="M38 18 V8 H58 V18 L62 21 H34 Z" fill={form === 'truck' || form === 'jet' ? p.secondary : p.primary} />
    <path d="M41 11 H55 V17 H41 Z" fill={p.accent}/><path d="M42 12 H54" stroke={robot.faction === 'autobot' ? '#7ad6ff' : '#f45050'} strokeWidth="2" />
    {(form === 'truck' || form === 'jet' || form === 'cassette') && <path d="M38 10 V4 H41 V10 M55 10 V4 H58 V10" fill={p.secondary} />}
    <path d="M34 21 H62 V40 H34 Z" fill={p.primary}/>
    {form === 'cassette' ? <g><rect x="39" y="25" width="18" height="10" fill={p.accent}/><circle cx="44" cy="30" r="2" fill="#263039"/><circle cx="52" cy="30" r="2" fill="#263039"/></g> : form === 'jet' ? <path d="M40 24 H56 L48 35 Z" fill={p.trim}/> : form === 'tank' ? <path d="M39 25 H57 V34 H39 Z M41 28 H55 M41 31 H55" fill={p.accent} stroke={p.secondary}/> : <g fill="#8fd3ff"><rect x="37" y="24" width="9" height="8"/><rect x="50" y="24" width="9" height="8"/></g>}
    <path d="M23 23 H34 V33 H31 V45 H24 Z M62 23 H73 V45 H66 V33 H62 Z" fill={p.primary}/>
    <path d="M24 35 H31 V43 H24 Z M65 35 H72 V43 H65 Z" fill={p.secondary}/>
    <path d="M36 40 H60 V45 H36 Z M36 45 H47 V57 H36 Z M49 45 H60 V57 H49 Z" fill={p.secondary}/>
    <path d="M35 56 H47 V60 H33 Z M49 56 H61 L63 60 H49 Z" fill="#263039"/>
    {form === 'ambulance' && <path d="M48 25 V33 M44 29 H52" stroke="#d42a2a" strokeWidth="2"/>}
  </g>
}
