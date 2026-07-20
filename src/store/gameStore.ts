import { create } from 'zustand'

import type { ClockSnapshot, GameSpeed } from '../game/GameClock'

interface DebugSnapshot {
  camera: { x: number; y: number; z: number }
  fps: number
}

interface GameUiState extends ClockSnapshot, DebugSnapshot {
  buildableCellCount: number
  gridCellSize: number
  isGridVisible: boolean
  setClock: (snapshot: ClockSnapshot) => void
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
  setClock: (snapshot) => set(snapshot),
  setDebug: (snapshot) => set(snapshot),
  setGridInfo: (gridCellSize, buildableCellCount) => set({ gridCellSize, buildableCellCount }),
  setGridVisible: (isGridVisible) => set({ isGridVisible }),
  setSpeed: (speed) => set({ speed }),
}))
