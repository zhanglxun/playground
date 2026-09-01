import type { TimeOfDayLabel } from '../domain/weather/dayCycle'
import { create } from 'zustand'

import type { ClockSnapshot, GameSpeed } from '../game/GameClock'
import type { BuildPreviewSnapshot } from '../input/BuildPreviewController'
import type { FacilityInstance } from '../domain/facilities/Facility'
import type { RoadPreviewSnapshot } from '../input/RoadDrawController'
import type { TutorialMissionSnapshot } from '../domain/missions/TutorialMissionSystem'
import type { VisitorInstance } from '../domain/visitors/Visitor'
import type { DecorationInstance } from '../domain/decorations/Decoration'
import type { DecorationPreviewSnapshot } from '../input/DecorationPreviewController'

interface DebugSnapshot {
  camera: { x: number; y: number; z: number }
  fps: number
}

/** 0~1 的园区一天进度，驱动 HUD 时钟。0 与 1 都是午夜。 */

interface GameUiState extends ClockSnapshot, DebugSnapshot, BuildPreviewSnapshot {
  coins: number
  badges: string[]
  facilities: FacilityInstance[]
  decorations: DecorationInstance[]
  formedZonePackIds: string[]
  activeFacilitySkinIds: string[]
  animalPopulations: Record<string, number>
  paddockReady: boolean
  activeDecorationDefinitionId: string | null
  decorationAnchor: DecorationPreviewSnapshot['anchor']
  decorationIsValid: DecorationPreviewSnapshot['isValid']
  decorationFailureReason: DecorationPreviewSnapshot['failureReason']
  decorationRotation: DecorationPreviewSnapshot['rotation']
  selectedDecorationId: string | null
  canUndoBuild: boolean
  selectedFacilityId: string | null
  actionMessage: string | null
  buildableCellCount: number
  gridCellSize: number
  isGridVisible: boolean
  roadModeActive: boolean
  roadDrawing: boolean
  roadPreviewCost: number
  roadPreviewValid: boolean | null
  roadCellCount: number
  roadGraphVersion: number
  visitorCount: number
  visitors: VisitorInstance[]
  selectedVisitorId: string | null
  cleanliness: number
  parkLevel: number
  experience: number
  availableHappyStars: number
  activeEventLabel: string | null
  missions: TutorialMissionSnapshot
  incomeFeedback: { id: number; amount: number; visitorCount: number } | null
  followTarget: { type: 'facility' | 'visitor'; id: string } | null
  dayFraction: number
  /** 真实时钟进度，不受钉选影响 —— 顶部只读时间读数走它。 */
  clockDayFraction: number
  /** 玩家钉住的时段，null 表示昼夜跟随时钟。 */
  pinnedTimeOfDay: TimeOfDayLabel | null
  setClock: (snapshot: ClockSnapshot) => void
  setDayFraction: (dayFraction: number) => void
  setDayCycle: (value: {
    dayFraction: number
    clockDayFraction: number
    pinnedTimeOfDay: TimeOfDayLabel | null
  }) => void
  setBuildPreview: (snapshot: BuildPreviewSnapshot) => void
  setParkBuildState: (coins: number, facilities: FacilityInstance[], canUndoBuild: boolean) => void
  setSelectedFacility: (facilityId: string | null) => void
  setDecorations: (decorations: DecorationInstance[]) => void
  setThemeZoneState: (formedZonePackIds: string[], activeFacilitySkinIds: string[]) => void
  setAnimalState: (animalPopulations: Record<string, number>, paddockReady: boolean) => void
  setDecorationPreview: (snapshot: DecorationPreviewSnapshot) => void
  setSelectedDecoration: (decorationId: string | null) => void
  setActionMessage: (message: string | null) => void
  setDebug: (snapshot: DebugSnapshot) => void
  setGridInfo: (cellSize: number, buildableCellCount: number) => void
  setGridVisible: (visible: boolean) => void
  setRoadPreview: (snapshot: RoadPreviewSnapshot) => void
  setRoadState: (cellCount: number, graphVersion: number) => void
  setVisitorCount: (count: number) => void
  setVisitors: (visitors: VisitorInstance[]) => void
  setSelectedVisitor: (visitorId: string | null) => void
  setCleanliness: (cleanliness: number) => void
  setProgression: (parkLevel: number, experience: number, availableHappyStars: number) => void
  setActiveEventLabel: (label: string | null) => void
  setMissions: (snapshot: TutorialMissionSnapshot) => void
  showIncomeFeedback: (amount: number, visitorCount: number) => void
  setSpeed: (speed: GameSpeed) => void
  setFollowTarget: (target: { type: 'facility' | 'visitor'; id: string } | null) => void
  setBadges: (badges: string[]) => void
}

export const useGameStore = create<GameUiState>((set) => ({
  elapsedGameSeconds: 0,
  isPaused: false,
  speed: 1,
  fps: 0,
  camera: { x: 0, y: 0, z: 0 },
  buildableCellCount: 0,
  gridCellSize: 0,
  isGridVisible: false,
  roadModeActive: false,
  roadDrawing: false,
  roadPreviewCost: 0,
  roadPreviewValid: null,
  roadCellCount: 0,
  roadGraphVersion: 0,
  visitorCount: 0,
  visitors: [],
  selectedVisitorId: null,
  cleanliness: 75,
  parkLevel: 1,
  experience: 0,
  availableHappyStars: 0,
  activeEventLabel: null,
  missions: {
    currentMission: null,
    completedMissionIds: [],
    happyStars: 0,
    unlockedFacilityIds: ['carousel'],
    completedCarouselRides: 0,
    completedRests: 0,
    completedIceCreamSales: 0,
    cleanliness: 75,
    completedFerrisWheelRides: 0,
    completedCoasterRides: 0,
    experiencedEventCount: 0,
    completedRepairs: 0,
    parkLevel: 1,
    freeBuildUnlocked: false,
  },
  incomeFeedback: null,
  followTarget: null,
  activeDefinitionId: null,
  anchor: null,
  hoveredCell: null,
  isValid: null,
  failureReason: null,
  rotation: 0,
  movingFacilityId: null,
  coins: 500,
  badges: [],
  facilities: [],
  decorations: [],
  formedZonePackIds: [],
  activeFacilitySkinIds: [],
  animalPopulations: {},
  paddockReady: false,
  activeDecorationDefinitionId: null,
  decorationAnchor: null,
  decorationIsValid: null,
  decorationFailureReason: null,
  decorationRotation: 0,
  selectedDecorationId: null,
  canUndoBuild: false,
  selectedFacilityId: null,
  actionMessage: null,
  dayFraction: 0,
  clockDayFraction: 0,
  pinnedTimeOfDay: null,
  setClock: (snapshot) => set(snapshot),
  setDayFraction: (dayFraction) => set({ dayFraction }),
  setDayCycle: (value) => set(value),
  setBuildPreview: (snapshot) => set(snapshot),
  setParkBuildState: (coins, facilities, canUndoBuild) => set({ coins, facilities, canUndoBuild }),
  setSelectedFacility: (selectedFacilityId) => set({ selectedFacilityId }),
  setDecorations: (decorations) => set({ decorations }),
  setThemeZoneState: (formedZonePackIds, activeFacilitySkinIds) =>
    set({ formedZonePackIds, activeFacilitySkinIds }),
  setAnimalState: (animalPopulations, paddockReady) => set({ animalPopulations, paddockReady }),
  setDecorationPreview: (snapshot) =>
    set({
      activeDecorationDefinitionId: snapshot.activeDecorationDefinitionId,
      decorationAnchor: snapshot.anchor,
      decorationIsValid: snapshot.isValid,
      decorationFailureReason: snapshot.failureReason,
      decorationRotation: snapshot.rotation,
    }),
  setSelectedDecoration: (selectedDecorationId) => set({ selectedDecorationId }),
  setActionMessage: (actionMessage) => set({ actionMessage }),
  setDebug: (snapshot) => set(snapshot),
  setGridInfo: (gridCellSize, buildableCellCount) => set({ gridCellSize, buildableCellCount }),
  setGridVisible: (isGridVisible) => set({ isGridVisible }),
  setRoadPreview: (snapshot) =>
    set({
      roadModeActive: snapshot.active,
      roadDrawing: snapshot.drawing,
      roadPreviewCost: snapshot.cost,
      roadPreviewValid: snapshot.isValid,
    }),
  setRoadState: (roadCellCount, roadGraphVersion) => set({ roadCellCount, roadGraphVersion }),
  setVisitorCount: (visitorCount) => set({ visitorCount }),
  setVisitors: (visitors) => set({ visitors }),
  setSelectedVisitor: (selectedVisitorId) => set({ selectedVisitorId }),
  setCleanliness: (cleanliness) => set({ cleanliness }),
  setProgression: (parkLevel, experience, availableHappyStars) =>
    set({ parkLevel, experience, availableHappyStars }),
  setActiveEventLabel: (activeEventLabel) => set({ activeEventLabel }),
  setMissions: (missions) => set({ missions }),
  showIncomeFeedback: (amount, visitorCount) =>
    set((state) => ({
      incomeFeedback: { id: (state.incomeFeedback?.id ?? 0) + 1, amount, visitorCount },
    })),
  setSpeed: (speed) => set({ speed }),
  setFollowTarget: (followTarget) => set({ followTarget }),
  setBadges: (badges) => set({ badges }),
}))
