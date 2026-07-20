import { create } from 'zustand'

import type { ClockSnapshot, GameSpeed } from '../game/GameClock'
import type { BuildPreviewSnapshot } from '../input/BuildPreviewController'
import type { FacilityInstance } from '../domain/facilities/Facility'

interface DebugSnapshot {
  camera: { x: number; y: number; z: number }
  fps: number
}

interface GameUiState extends ClockSnapshot, DebugSnapshot, BuildPreviewSnapshot {
  coins: number
  facilities: FacilityInstance[]
  canUndoBuild: boolean
  selectedFacilityId: string | null
  actionMessage: string | null
  buildableCellCount: number
  gridCellSize: number
  isGridVisible: boolean
  setClock: (snapshot: ClockSnapshot) => void
  setBuildPreview: (snapshot: BuildPreviewSnapshot) => void
  setParkBuildState: (coins: number, facilities: FacilityInstance[], canUndoBuild: boolean) => void
  setSelectedFacility: (facilityId: string | null) => void
  setActionMessage: (message: string | null) => void
  setDebug: (snapshot: DebugSnapshot) => void
  setGridInfo: (cellSize: number, buildableCellCount: number) => void
  setGridVisible: (visible: boolean) => void
  setSpeed: (speed: GameSpeed) => void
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
  activeDefinitionId: null,
  anchor: null,
  hoveredCell: null,
  isValid: null,
  failureReason: null,
  rotation: 0,
  movingFacilityId: null,
  coins: 500,
  facilities: [],
  canUndoBuild: false,
  selectedFacilityId: null,
  actionMessage: null,
  setClock: (snapshot) => set(snapshot),
  setBuildPreview: (snapshot) => set(snapshot),
  setParkBuildState: (coins, facilities, canUndoBuild) => set({ coins, facilities, canUndoBuild }),
  setSelectedFacility: (selectedFacilityId) => set({ selectedFacilityId }),
  setActionMessage: (actionMessage) => set({ actionMessage }),
  setDebug: (snapshot) => set(snapshot),
  setGridInfo: (gridCellSize, buildableCellCount) => set({ gridCellSize, buildableCellCount }),
  setGridVisible: (isGridVisible) => set({ isGridVisible }),
  setSpeed: (speed) => set({ speed }),
}))
