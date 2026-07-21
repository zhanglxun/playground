import type * as THREE from 'three'

import type { FacilityRotation } from '../domain/facilities/Facility'
import type { MissionDefinition } from '../domain/missions/TutorialMissionSystem'
import type { ParkEventDefinition, ParkEventType } from '../domain/events/ParkEvent'
import type { GridCoordinate, MapGridConfig } from '../domain/world/MapGrid'
import type { ThemeFacilityCatalog } from './createThemeFacilityCatalog'
import type { GameSave } from '../save/GameSave'
import type { DecorationDefinition, DecorationInstance } from '../domain/decorations/Decoration'
import type { WeatherPalette } from '../domain/weather/Weather'

export type ThemeId = string

export interface ThemeBranding {
  cityName: string
  gameTitle: string
  sceneAriaLabel: string
  tutorialCompleteMessage: string
}

export interface WorldEnvironmentDefinition {
  groundSurfaceY: number
  waterLevel: number
  backgroundColor: number
  fogNear: number
  fogFar: number
}

export interface WorldCameraDefinition {
  boundary: number
  initialPosition: readonly [x: number, y: number, z: number]
  initialTarget: readonly [x: number, y: number, z: number]
  viewHeight: number
  minPolarAngleDegrees: number
  maxPolarAngleDegrees: number
  minZoom: number
  maxZoom: number
}

export interface WorldDefinition {
  mapGrid: MapGridConfig
  entrance: GridCoordinate
  environment: WorldEnvironmentDefinition
  camera: WorldCameraDefinition
}

export interface LandmarkDefinition {
  id: string
  name: string
  kind: 'architecture' | 'natural' | 'infrastructure'
  worldPosition: readonly [x: number, y: number, z: number]
  protectedZoneId?: string
  interactionAnchor?: GridCoordinate
}

export interface AmbientElementDefinition {
  id: string
  name: string
  kind:
    | 'water'
    | 'watercraft'
    | 'vegetation'
    | 'traffic'
    | 'lighting'
    | 'promenade'
    | 'skyline'
    | 'entrance'
  interactionAnchor?: GridCoordinate
}

export interface ProtectedZone {
  id: string
  name: string
  cells: readonly GridCoordinate[]
}

export interface ThemeSceneDefinition {
  landmarks: readonly LandmarkDefinition[]
  ambientElements: readonly AmbientElementDefinition[]
  protectedZones: readonly ProtectedZone[]
}

export interface InitialFacilityState {
  id: string
  definitionId: string
  gridPosition: GridCoordinate
  rotation: FacilityRotation
  movable: boolean
  demolishable: boolean
}

export interface InitialParkState {
  layoutVersion: number
  coins: number
  cleanliness: number
  roads: readonly GridCoordinate[]
  facilities: readonly InitialFacilityState[]
  decorations?: readonly DecorationInstance[]
  cameraFocusTargetId: string
  guide: {
    targetId: string
    approachRoad: GridCoordinate
  }
  minimumBuildableRatio: number
}

export interface WorldRuntime {
  root: THREE.Group
  update(elapsedGameSeconds: number): void
  dispose(): void
  /** Shared vegetation/ground materials for SeasonTintController; omitted if a theme has none to register. */
  seasonalMaterials?: readonly THREE.MeshStandardMaterial[]
}

export type WorldFactory = (definition: Readonly<WorldDefinition>) => WorldRuntime

export interface ThemeMissionSet {
  definitions: readonly MissionDefinition[]
  initialUnlockedFacilityIds: readonly string[]
  referencedFacilityIds: readonly string[]
}

export interface ThemeModelCatalog {
  facilityModelKeys: readonly string[]
  decorationModelKeys?: readonly string[]
}

export interface ZonePack {
  id: string
  name: string
  icon: string
  scope: 'universal' | ThemeId
  palette: string
  groundPavingKey: string
  decorations: readonly string[]
  facilitySkins: readonly string[]
  unlock: { requiredHappyStars?: number; requiredParkRating?: number; achievementId?: string }
  zoneDetection: { minCount: number; adjacency: 4 | 8 }
}

export interface FacilitySkinOverride {
  id: string
  baseFacilityType: string
  zonePackId: string
  name: string
  modelKey: string
  palette?: string
}

export interface ThemeContent {
  zonePacks: readonly ZonePack[]
  decorations: Readonly<Record<string, DecorationDefinition>>
  facilitySkins: Readonly<Record<string, FacilitySkinOverride>>
}

export interface ThemeSaveMigration {
  fromVersion: number
  toVersion: number
  migrate(save: GameSave): GameSave
}

interface ThemeExtensionBase {
  id: string
  name: string
}

export interface AnimalPopulationExtension extends ThemeExtensionBase {
  kind: 'animal-population'
  speciesId: string
  habitatElementId: string
  initialCount: number
  maximumCount: number
  movementRadius: number
  visitorAppeal: number
}

export interface ExplorationSiteExtension extends ThemeExtensionBase {
  kind: 'exploration-site'
  siteElementId: string
  discoveries: readonly {
    id: string
    label: string
  }[]
}

export interface EnvironmentalModifierExtension extends ThemeExtensionBase {
  kind: 'environmental-modifier'
  modifier: 'sandstorm' | 'eco-season'
  targetElementIds: readonly string[]
  durationSeconds: number
  intensity: number
}

export type ThemeExtensionDefinition =
  AnimalPopulationExtension | ExplorationSiteExtension | EnvironmentalModifierExtension

export interface ThemePack {
  id: ThemeId
  version: number
  branding: ThemeBranding
  world: WorldDefinition
  scene: ThemeSceneDefinition
  createWorld: WorldFactory
  facilities: ThemeFacilityCatalog
  models: ThemeModelCatalog
  missions: ThemeMissionSet
  events: Readonly<Record<ParkEventType, ParkEventDefinition>>
  weatherPalette: WeatherPalette
  initialState: InitialParkState
  content?: ThemeContent
  extensions?: readonly ThemeExtensionDefinition[]
  saveMigrations?: readonly ThemeSaveMigration[]
}
