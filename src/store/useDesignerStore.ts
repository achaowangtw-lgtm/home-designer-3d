'use client';

import { create } from 'zustand';
import {
  AuthUser,
  Corner,
  CustomGlbModelItem,
  DesignStyleId,
  DesignVersionSnapshot,
  EditorTool,
  PlacedFurniture,
  PricingTier,
  Room,
  ViewMode,
  Wall,
  WallOpening,
} from '@/types/designer';
import {
  FURNITURE_CATALOG,
  MATERIAL_CATALOG,
  getDesignStylePreset,
} from '@/data/catalog';
import { calculateProjectBudget, getPolygonAreaCm2 } from '@/utils/calculator';
import { API_BASE_URL } from '@/lib/api';

const STORAGE_KEY = 'homedesigner_saved_versions_v1';
const AUTH_TOKEN_KEY = 'homedesigner_auth_token_v1';
const API_BASE = API_BASE_URL;
const MAX_HISTORY_STEPS = 50;

export interface DesignHistorySnapshot {
  projectTitle: string;
  designStyle: DesignStyleId;
  ceilingHeightCm: number;
  pricingTier: PricingTier;
  includeProtectionAndCleanup: boolean;
  includeBasicElectrical: boolean;
  customUnitPrices: Record<string, number>;
  scalePxPerCm: number;
  corners: Corner[];
  walls: Wall[];
  rooms: Room[];
  furnitures: PlacedFurniture[];
}

function cloneSnapshot(state: DesignHistorySnapshot): DesignHistorySnapshot {
  return {
    projectTitle: state.projectTitle,
    designStyle: state.designStyle,
    ceilingHeightCm: state.ceilingHeightCm,
    pricingTier: state.pricingTier,
    includeProtectionAndCleanup: state.includeProtectionAndCleanup,
    includeBasicElectrical: state.includeBasicElectrical,
    customUnitPrices: { ...state.customUnitPrices },
    scalePxPerCm: state.scalePxPerCm,
    corners: JSON.parse(JSON.stringify(state.corners)),
    walls: JSON.parse(JSON.stringify(state.walls)),
    rooms: JSON.parse(JSON.stringify(state.rooms)),
    furnitures: JSON.parse(JSON.stringify(state.furnitures)),
  };
}

function validateSelection(
  sel: DesignerState['selectedElement'],
  snap: DesignHistorySnapshot
): DesignerState['selectedElement'] {
  if (!sel) return null;
  if (sel.type === 'wall' && snap.walls.some((w) => w.id === sel.id)) return sel;
  if (sel.type === 'room' && snap.rooms.some((r) => r.id === sel.id)) return sel;
  if (sel.type === 'furniture' && snap.furnitures.some((f) => f.instanceId === sel.id)) return sel;
  if (sel.type === 'corner' && snap.corners.some((c) => c.id === sel.id)) return sel;
  if (sel.type === 'opening') {
    const wall = snap.walls.find((w) => w.id === sel.wallId);
    if (wall && wall.openings.some((o) => o.id === sel.openingId)) return sel;
  }
  return null;
}

interface DesignerState {
  projectTitle: string;
  designStyle: DesignStyleId;
  ceilingHeightCm: number;
  pricingTier: PricingTier;
  viewMode: ViewMode;
  activeTool: EditorTool;
  floorplanImageUrl: string | null;
  floorplanOpacity: number;
  scalePxPerCm: number; // default 1 px = 1 cm on canvas base scale

  corners: Corner[];
  walls: Wall[];
  rooms: Room[];
  furnitures: PlacedFurniture[];

  selectedElement:
  | { type: 'wall'; id: string }
  | { type: 'room'; id: string }
  | { type: 'furniture'; id: string }
  | { type: 'corner'; id: string }
  | { type: 'opening'; wallId: string; openingId: string }
  | null;

  includeProtectionAndCleanup: boolean;
  includeBasicElectrical: boolean;
  customUnitPrices: Record<string, number>;

  savedVersions: DesignVersionSnapshot[];
  activeVersionId: string | null;

  authUser: AuthUser | null;
  authToken: string | null;
  customGlbModels: CustomGlbModelItem[];

  historyPast: DesignHistorySnapshot[];
  historyFuture: DesignHistorySnapshot[];
  lastHistoryTag: string | null;
  lastHistoryAt: number;

  // Actions
  initAuthAndCloudSync: () => Promise<void>;
  setAuthSession: (token: string, user: AuthUser) => Promise<void>;
  logoutAuth: () => void;
  addCustomGlbModel: (model: CustomGlbModelItem) => void;
  placeCustomGlbFurniture: (model: CustomGlbModelItem) => void;
  captureDesignSnapshot: () => DesignHistorySnapshot;
  pushHistorySnapshot: (snapshot?: DesignHistorySnapshot, coalesceTag?: string) => void;
  undo: () => boolean;
  redo: () => boolean;
  setProjectTitle: (title: string) => void;
  loadSavedVersionsFromStorage: () => void;
  saveVersionSnapshot: (versionName: string) => DesignVersionSnapshot;
  updateActiveVersionSnapshot: (overrideName?: string) => DesignVersionSnapshot | null;
  loadVersionSnapshot: (versionId: string) => void;
  deleteVersionSnapshot: (versionId: string) => void;
  importVersionsFromJson: (snapshots: DesignVersionSnapshot[]) => void;
  resetToBlankProject: () => void;
  setCeilingHeightCm: (height: number) => void;
  setPricingTier: (tier: PricingTier) => void;
  setViewMode: (mode: ViewMode) => void;
  setActiveTool: (tool: EditorTool) => void;
  setFloorplanImage: (url: string | null) => void;
  setFloorplanOpacity: (opacity: number) => void;
  setScalePxPerCm: (scale: number) => void;
  setSelectedElement: (sel: DesignerState['selectedElement']) => void;
  toggleExtraEngineering: (key: 'includeProtectionAndCleanup' | 'includeBasicElectrical') => void;
  setCustomItemUnitPrice: (itemId: string, price: number | null) => void;
  resetAllCustomUnitPrices: () => void;
  applyDesignStyle: (styleId: DesignStyleId) => void;

  // Geometry mutations
  moveCorner: (id: string, x: number, y: number) => void;
  addWallWithCorners: (x1: number, y1: number, x2: number, y2: number) => void;
  addRoomFromPoints: (points: Array<{ x: number; y: number }>, name?: string) => void;
  deleteSelected: () => void;
  updateWallMaterial: (wallId: string, materialId: string) => void;
  updateAllWallsMaterial: (materialId: string) => void;
  updateRoomFloorMaterial: (roomId: string, materialId: string) => void;
  updateRoomCeilingMaterial: (roomId: string, ceilingMaterialId: string) => void;
  updateAllRoomsCeilingMaterial: (ceilingMaterialId: string) => void;
  updateRoomCeilingDrop: (roomId: string, dropCm: number) => void;
  updateRoomLightsCount: (roomId: string, count: number) => void;
  updateRoomName: (roomId: string, name: string) => void;
  addOpeningToWall: (wallId: string, type: 'door' | 'window', offsetFromStartCm: number) => void;
  updateOpening: (wallId: string, openingId: string, patch: Partial<WallOpening>) => void;

  // Furniture mutations
  addFurnitureFromCatalog: (catalogId: string) => void;
  moveFurniture: (instanceId: string, x: number, z: number) => void;
  rotateFurniture: (instanceId: string, deltaDeg?: number) => void;
  updateFurnitureDimensions: (
    instanceId: string,
    dims: Partial<PlacedFurniture['dimensionsCm']>
  ) => void;
  updateFurnitureColor: (instanceId: string, colorHex: string) => void;
  updateFurnitureCustomPrice: (instanceId: string, price: number | null) => void;

  // Presets / AI layout apply
  applyPresetLayout: (preset: 'two_bedroom' | 'studio' | 'ai_detected', customData?: {
    corners: Corner[];
    walls: Wall[];
    rooms: Room[];
    furnitures?: PlacedFurniture[];
  }) => void;
}

const INITIAL_TWO_BEDROOM = {
  corners: [
    // Outer boundary: 800cm x 550cm (approx 13.3 坪)
    { id: 'c1', x: -400, y: -275 },
    { id: 'c2', x: 100, y: -275 },
    { id: 'c3', x: 400, y: -275 },
    { id: 'c4', x: 400, y: 25 },
    { id: 'c5', x: 400, y: 275 },
    { id: 'c6', x: 100, y: 275 },
    { id: 'c7', x: -400, y: 275 },
    // Interior partition junction
    { id: 'c8', x: 100, y: 25 },
  ] as Corner[],
  walls: [
    // Living + Dining outer walls
    {
      id: 'w1',
      startCornerId: 'c1',
      endCornerId: 'c2',
      thicknessCm: 15,
      materialId: 'wall_warm_white',
      openings: [
        {
          id: 'op_win_1',
          type: 'window',
          offsetFromStartCm: 140,
          widthCm: 220,
          heightCm: 135,
          elevationCm: 85,
        },
      ],
    },
    {
      id: 'w2',
      startCornerId: 'c2',
      endCornerId: 'c3',
      thicknessCm: 15,
      materialId: 'wall_warm_white',
      openings: [
        {
          id: 'op_win_2',
          type: 'window',
          offsetFromStartCm: 80,
          widthCm: 140,
          heightCm: 120,
          elevationCm: 90,
        },
      ],
    },
    {
      id: 'w3',
      startCornerId: 'c3',
      endCornerId: 'c4',
      thicknessCm: 15,
      materialId: 'wall_milk_tea',
      openings: [],
    },
    {
      id: 'w4',
      startCornerId: 'c4',
      endCornerId: 'c5',
      thicknessCm: 15,
      materialId: 'wall_sage_green',
      openings: [
        {
          id: 'op_win_3',
          type: 'window',
          offsetFromStartCm: 65,
          widthCm: 120,
          heightCm: 120,
          elevationCm: 90,
        },
      ],
    },
    {
      id: 'w5',
      startCornerId: 'c5',
      endCornerId: 'c6',
      thicknessCm: 15,
      materialId: 'wall_warm_white',
      openings: [],
    },
    {
      id: 'w6',
      startCornerId: 'c6',
      endCornerId: 'c7',
      thicknessCm: 15,
      materialId: 'wall_warm_white',
      openings: [
        {
          id: 'op_door_main',
          type: 'door',
          offsetFromStartCm: 360,
          widthCm: 100,
          heightCm: 210,
          elevationCm: 0,
        },
      ],
    },
    {
      id: 'w7',
      startCornerId: 'c7',
      endCornerId: 'c1',
      thicknessCm: 15,
      materialId: 'wall_milk_tea',
      openings: [],
    },
    // Interior partitions
    {
      id: 'w8',
      startCornerId: 'c2',
      endCornerId: 'c8',
      thicknessCm: 12,
      materialId: 'wall_warm_white',
      openings: [
        {
          id: 'op_door_bed1',
          type: 'door',
          offsetFromStartCm: 180,
          widthCm: 90,
          heightCm: 210,
          elevationCm: 0,
        },
      ],
    },
    {
      id: 'w9',
      startCornerId: 'c8',
      endCornerId: 'c6',
      thicknessCm: 12,
      materialId: 'wall_warm_white',
      openings: [
        {
          id: 'op_door_bed2',
          type: 'door',
          offsetFromStartCm: 40,
          widthCm: 90,
          heightCm: 210,
          elevationCm: 0,
        },
      ],
    },
    {
      id: 'w10',
      startCornerId: 'c8',
      endCornerId: 'c4',
      thicknessCm: 12,
      materialId: 'wall_warm_white',
      openings: [],
    },
  ] as Wall[],
  rooms: [
    {
      id: 'r_living',
      name: '客餐廳公共區',
      cornerIds: ['c1', 'c2', 'c8', 'c6', 'c7'],
      floorMaterialId: 'floor_oak_wood',
    },
    {
      id: 'r_master_bed',
      name: '主臥室',
      cornerIds: ['c2', 'c3', 'c4', 'c8'],
      floorMaterialId: 'floor_oak_wood',
    },
    {
      id: 'r_second_bed',
      name: '次臥 / 書房',
      cornerIds: ['c8', 'c4', 'c5', 'c6'],
      floorMaterialId: 'floor_spc_gray',
    },
  ] as Room[],
  furnitures: [
    {
      instanceId: 'f_1',
      catalogId: 'cat_sofa_3seat',
      name: '北歐三人座亞麻布沙發',
      shapeType: 'sofa',
      position: { x: -160, z: -185 },
      rotationYDeg: 0,
      dimensionsCm: { width: 220, depth: 92, height: 82 },
      colorHex: '#D5CFC7',
      customPrice: null,
    },
    {
      instanceId: 'f_2',
      catalogId: 'cat_coffee_table',
      name: '大茶几桌',
      shapeType: 'table',
      position: { x: -160, z: -75 },
      rotationYDeg: 0,
      dimensionsCm: { width: 110, depth: 60, height: 42 },
      colorHex: '#C8A57E',
      customPrice: null,
    },
    {
      instanceId: 'f_3',
      catalogId: 'cat_tv_stand',
      name: '實木貼皮落地電視櫃',
      shapeType: 'tv_stand',
      position: { x: -370, z: -85 },
      rotationYDeg: 90,
      dimensionsCm: { width: 180, depth: 42, height: 50 },
      colorHex: '#B68E65',
      customPrice: null,
    },
    {
      instanceId: 'f_4',
      catalogId: 'cat_dining_table_4',
      name: '四人座餐桌椅組（一桌四椅）',
      shapeType: 'table',
      position: { x: -160, z: 145 },
      rotationYDeg: 0,
      dimensionsCm: { width: 140, depth: 80, height: 75 },
      colorHex: '#A77E58',
      customPrice: null,
    },
    {
      instanceId: 'f_5',
      catalogId: 'cat_bed_double',
      name: '標準雙人床架＋獨立筒床墊 (5x6.2尺)',
      shapeType: 'bed',
      position: { x: 290, z: -135 },
      rotationYDeg: -90,
      dimensionsCm: { width: 155, depth: 195, height: 95 },
      colorHex: '#E5E0D8',
      customPrice: null,
    },
    {
      instanceId: 'f_6',
      catalogId: 'cat_wardrobe_sliding',
      name: '頂天系統衣櫃（連工帶料）',
      shapeType: 'wardrobe',
      position: { x: 250, z: -15 },
      rotationYDeg: 180,
      dimensionsCm: { width: 180, depth: 60, height: 240 },
      colorHex: '#EFECE6',
      customPrice: null,
    },
    {
      instanceId: 'f_7',
      catalogId: 'cat_study_desk',
      name: '書桌＋人體工學工作椅',
      shapeType: 'desk',
      position: { x: 260, z: 225 },
      rotationYDeg: 180,
      dimensionsCm: { width: 140, depth: 60, height: 75 },
      colorHex: '#C79F79',
      customPrice: null,
    },
  ] as PlacedFurniture[],
};

export const useDesignerStore = create<DesignerState>((set, get) => ({
  projectTitle: '未命名空白方案',
  designStyle: 'default',
  ceilingHeightCm: 280,
  pricingTier: 'standard',
  viewMode: 'split',
  activeTool: 'select',
  floorplanImageUrl: null,
  floorplanOpacity: 0.45,
  scalePxPerCm: 1,

  corners: [],
  walls: [],
  rooms: [],
  furnitures: [],

  selectedElement: null,
  includeProtectionAndCleanup: true,
  includeBasicElectrical: true,
  customUnitPrices: {},
  savedVersions: [],
  activeVersionId: null,
  authUser: null,
  authToken: null,
  customGlbModels: [],
  historyPast: [],
  historyFuture: [],
  lastHistoryTag: null,
  lastHistoryAt: 0,

  initAuthAndCloudSync: async () => {
    if (typeof window === 'undefined') return;
    // 1. Load custom GLB models from backend
    fetch(`${API_BASE}/api/v1/models`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.models)) {
          set({ customGlbModels: data.models });
        }
      })
      .catch(() => {});

    // 2. Restore JWT auth token & sync cloud projects
    const token = window.localStorage.getItem(AUTH_TOKEN_KEY);
    if (!token) return;

    try {
      const meRes = await fetch(`${API_BASE}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!meRes.ok) {
        window.localStorage.removeItem(AUTH_TOKEN_KEY);
        return;
      }
      const user = (await meRes.json()) as AuthUser;
      set({ authUser: user, authToken: token });

      const projRes = await fetch(`${API_BASE}/api/v1/projects`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (projRes.ok) {
        const projData = await projRes.json();
        const cloudSnaps: DesignVersionSnapshot[] = (projData.projects || [])
          .map((p: { scene_data?: DesignVersionSnapshot }) => p.scene_data)
          .filter((s: DesignVersionSnapshot | undefined): s is DesignVersionSnapshot => Boolean(s && s.id));
        if (cloudSnaps.length > 0) {
          const merged = [...cloudSnaps, ...get().savedVersions];
          const unique = Array.from(new Map(merged.map((item) => [item.id, item])).values());
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(unique));
          set({ savedVersions: unique });
        }
      }
    } catch {
      // Backend offline; keep localStorage versions
    }
  },

  setAuthSession: async (token, user) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    }
    set({ authToken: token, authUser: user });
    await get().initAuthAndCloudSync();
  },

  logoutAuth: () => {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
    }
    set({ authToken: null, authUser: null });
  },

  addCustomGlbModel: (model) =>
    set((state) => ({
      customGlbModels: [model, ...state.customGlbModels.filter((m) => m.id !== model.id)],
    })),

  placeCustomGlbFurniture: (model) => {
    get().pushHistorySnapshot();
    const newInstance: PlacedFurniture = {
      instanceId: `f_glb_${Date.now()}`,
      catalogId: model.id,
      name: model.name,
      shapeType: 'custom_glb',
      position: { x: 0, z: 0 },
      rotationYDeg: 0,
      dimensionsCm: { ...model.defaultDimensionsCm },
      colorHex: '#CBD5E1',
      customPrice: model.defaultPrice,
      modelUrl: model.modelUrl,
    };
    set((state) => ({
      furnitures: [...state.furnitures, newInstance],
      selectedElement: { type: 'furniture', id: newInstance.instanceId },
    }));
  },

  captureDesignSnapshot: () => cloneSnapshot(get()),

  pushHistorySnapshot: (snapshot, coalesceTag) => {
    const state = get();
    const now = Date.now();
    if (
      coalesceTag &&
      state.lastHistoryTag === coalesceTag &&
      now - state.lastHistoryAt < 800
    ) {
      set({ lastHistoryAt: now });
      return;
    }

    const snap = snapshot ? cloneSnapshot(snapshot) : cloneSnapshot(state);
    const nextPast = [...state.historyPast, snap].slice(-MAX_HISTORY_STEPS);
    set({
      historyPast: nextPast,
      historyFuture: [],
      lastHistoryTag: coalesceTag ?? null,
      lastHistoryAt: now,
    });
  },

  undo: () => {
    const state = get();
    if (state.historyPast.length === 0) return false;
    const prev = state.historyPast[state.historyPast.length - 1];
    const current = cloneSnapshot(state);

    set({
      ...cloneSnapshot(prev),
      historyPast: state.historyPast.slice(0, -1),
      historyFuture: [...state.historyFuture, current].slice(-MAX_HISTORY_STEPS),
      selectedElement: validateSelection(state.selectedElement, prev),
      lastHistoryTag: null,
      lastHistoryAt: 0,
    });
    return true;
  },

  redo: () => {
    const state = get();
    if (state.historyFuture.length === 0) return false;
    const next = state.historyFuture[state.historyFuture.length - 1];
    const current = cloneSnapshot(state);

    set({
      ...cloneSnapshot(next),
      historyPast: [...state.historyPast, current].slice(-MAX_HISTORY_STEPS),
      historyFuture: state.historyFuture.slice(0, -1),
      selectedElement: validateSelection(state.selectedElement, next),
      lastHistoryTag: null,
      lastHistoryAt: 0,
    });
    return true;
  },

  setProjectTitle: (projectTitle) => {
    get().pushHistorySnapshot(undefined, 'projectTitle');
    set({ projectTitle });
  },

  loadSavedVersionsFromStorage: () => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DesignVersionSnapshot[];
        if (Array.isArray(parsed)) {
          set({ savedVersions: parsed });
        }
      }
    } catch (e) {
      console.error('Failed to load saved versions from localStorage', e);
    }
  },

  saveVersionSnapshot: (versionName) => {
    const state = get();
    const budget = calculateProjectBudget({
      corners: state.corners,
      walls: state.walls,
      rooms: state.rooms,
      furnitures: state.furnitures,
      ceilingHeightCm: state.ceilingHeightCm,
      pricingTier: state.pricingTier,
      includeProtectionAndCleanup: state.includeProtectionAndCleanup,
      includeBasicElectrical: state.includeBasicElectrical,
      customUnitPrices: state.customUnitPrices,
    });

    const snapshot: DesignVersionSnapshot = {
      id: `ver_${Date.now()}`,
      versionName: versionName.trim() || `設計方案 V${state.savedVersions.length + 1}`,
      savedAt: new Date().toLocaleString('zh-TW', { hour12: false }),
      projectTitle: state.projectTitle,
      designStyle: state.designStyle,
      ceilingHeightCm: state.ceilingHeightCm,
      pricingTier: state.pricingTier,
      includeProtectionAndCleanup: state.includeProtectionAndCleanup,
      includeBasicElectrical: state.includeBasicElectrical,
      customUnitPrices: { ...state.customUnitPrices },
      corners: JSON.parse(JSON.stringify(state.corners)),
      walls: JSON.parse(JSON.stringify(state.walls)),
      rooms: JSON.parse(JSON.stringify(state.rooms)),
      furnitures: JSON.parse(JSON.stringify(state.furnitures)),
      summary: {
        totalFloorPing: budget.totalFloorPing,
        totalWallPaintPing: budget.totalWallPaintPing,
        hardDecorationTotal: budget.hardDecorationTotal,
        softFurnitureTotal: budget.softFurnitureTotal,
        grandTotal: budget.grandTotal,
        furnitureCount: state.furnitures.length,
      },
    };

    const nextList = [snapshot, ...state.savedVersions];
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextList));
    }

    // Sync to FastAPI DB (linked to logged-in user when authToken is present)
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (state.authToken) {
      headers.Authorization = `Bearer ${state.authToken}`;
    }
    fetch(`${API_BASE}/api/v1/projects`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        id: snapshot.id,
        title: snapshot.projectTitle,
        version_name: snapshot.versionName,
        design_style: snapshot.designStyle || 'default',
        ceiling_height_cm: snapshot.ceilingHeightCm,
        pricing_tier: snapshot.pricingTier,
        scene_data: snapshot,
      }),
    }).catch(() => { });

    set({ savedVersions: nextList, activeVersionId: snapshot.id });
    return snapshot;
  },

  updateActiveVersionSnapshot: (overrideName) => {
    const state = get();
    if (!state.activeVersionId) return null;
    const existing = state.savedVersions.find((v) => v.id === state.activeVersionId);
    if (!existing) return null;

    const budget = calculateProjectBudget({
      corners: state.corners,
      walls: state.walls,
      rooms: state.rooms,
      furnitures: state.furnitures,
      ceilingHeightCm: state.ceilingHeightCm,
      pricingTier: state.pricingTier,
      includeProtectionAndCleanup: state.includeProtectionAndCleanup,
      includeBasicElectrical: state.includeBasicElectrical,
      customUnitPrices: state.customUnitPrices,
    });

    const updatedSnapshot: DesignVersionSnapshot = {
      id: existing.id,
      versionName: overrideName?.trim() || existing.versionName,
      savedAt: new Date().toLocaleString('zh-TW', { hour12: false }),
      projectTitle: state.projectTitle,
      designStyle: state.designStyle,
      ceilingHeightCm: state.ceilingHeightCm,
      pricingTier: state.pricingTier,
      includeProtectionAndCleanup: state.includeProtectionAndCleanup,
      includeBasicElectrical: state.includeBasicElectrical,
      customUnitPrices: { ...state.customUnitPrices },
      corners: JSON.parse(JSON.stringify(state.corners)),
      walls: JSON.parse(JSON.stringify(state.walls)),
      rooms: JSON.parse(JSON.stringify(state.rooms)),
      furnitures: JSON.parse(JSON.stringify(state.furnitures)),
      summary: {
        totalFloorPing: budget.totalFloorPing,
        totalWallPaintPing: budget.totalWallPaintPing,
        hardDecorationTotal: budget.hardDecorationTotal,
        softFurnitureTotal: budget.softFurnitureTotal,
        grandTotal: budget.grandTotal,
        furnitureCount: state.furnitures.length,
      },
    };

    const nextList = state.savedVersions.map((v) =>
      v.id === existing.id ? updatedSnapshot : v
    );
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextList));
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (state.authToken) {
      headers.Authorization = `Bearer ${state.authToken}`;
    }
    fetch(`${API_BASE}/api/v1/projects`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        id: updatedSnapshot.id,
        title: updatedSnapshot.projectTitle,
        version_name: updatedSnapshot.versionName,
        design_style: updatedSnapshot.designStyle || 'default',
        ceiling_height_cm: updatedSnapshot.ceilingHeightCm,
        pricing_tier: updatedSnapshot.pricingTier,
        scene_data: updatedSnapshot,
      }),
    }).catch(() => {});

    set({ savedVersions: nextList, activeVersionId: updatedSnapshot.id });
    return updatedSnapshot;
  },

  loadVersionSnapshot: (versionId) => {
    const target = get().savedVersions.find((v) => v.id === versionId);
    if (!target) return;
    get().pushHistorySnapshot();

    set({
      projectTitle: target.projectTitle,
      designStyle: target.designStyle || 'default',
      ceilingHeightCm: target.ceilingHeightCm,
      pricingTier: target.pricingTier,
      includeProtectionAndCleanup: target.includeProtectionAndCleanup,
      includeBasicElectrical: target.includeBasicElectrical,
      customUnitPrices: { ...(target.customUnitPrices || {}) },
      corners: JSON.parse(JSON.stringify(target.corners)),
      walls: JSON.parse(JSON.stringify(target.walls)),
      rooms: JSON.parse(JSON.stringify(target.rooms)),
      furnitures: JSON.parse(JSON.stringify(target.furnitures)),
      activeVersionId: target.id,
      selectedElement: null,
    });
  },

  deleteVersionSnapshot: (versionId) => {
    const token = get().authToken;
    const nextList = get().savedVersions.filter((v) => v.id !== versionId);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextList));
    }
    if (token) {
      fetch(`${API_BASE}/api/v1/projects/${encodeURIComponent(versionId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    set((state) => ({
      savedVersions: nextList,
      activeVersionId: state.activeVersionId === versionId ? null : state.activeVersionId,
    }));
  },

  importVersionsFromJson: (snapshots) => {
    const merged = [...snapshots, ...get().savedVersions];
    const unique = Array.from(new Map(merged.map((item) => [item.id, item])).values());
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(unique));
    }
    set({ savedVersions: unique });
  },

  resetToBlankProject: () => {
    const state = get();
    if (
      state.corners.length > 0 ||
      state.walls.length > 0 ||
      state.rooms.length > 0 ||
      state.furnitures.length > 0
    ) {
      state.pushHistorySnapshot();
    }
    set({
      projectTitle: '未命名空白方案',
      designStyle: 'default',
      ceilingHeightCm: 280,
      pricingTier: 'standard',
      activeTool: 'select',
      floorplanImageUrl: null,
      customUnitPrices: {},
      corners: [],
      walls: [],
      rooms: [],
      furnitures: [],
      selectedElement: null,
      activeVersionId: null,
    });
  },
  setCeilingHeightCm: (ceilingHeightCm) => {
    get().pushHistorySnapshot(undefined, 'ceilingHeightCm');
    set({ ceilingHeightCm: Math.max(220, Math.min(450, ceilingHeightCm)) });
  },
  setPricingTier: (pricingTier) => {
    if (get().pricingTier === pricingTier) return;
    get().pushHistorySnapshot();
    set({ pricingTier });
  },
  setViewMode: (viewMode) => set({ viewMode }),
  setActiveTool: (activeTool) => set({ activeTool }),
  setFloorplanImage: (floorplanImageUrl) => set({ floorplanImageUrl }),
  setFloorplanOpacity: (floorplanOpacity) => set({ floorplanOpacity }),
  setScalePxPerCm: (scalePxPerCm) => {
    if (get().scalePxPerCm === scalePxPerCm) return;
    get().pushHistorySnapshot();
    set({ scalePxPerCm });
  },
  setSelectedElement: (selectedElement) => set({ selectedElement }),
  toggleExtraEngineering: (key) => {
    get().pushHistorySnapshot();
    set((state) => ({ [key]: !state[key] }));
  },

  setCustomItemUnitPrice: (itemId, price) => {
    if (itemId.startsWith('furn_')) {
      const instanceId = itemId.slice(5);
      get().updateFurnitureCustomPrice(instanceId, price);
      return;
    }

    get().pushHistorySnapshot(undefined, `customPrice_${itemId}`);
    set((state) => {
      const next = { ...state.customUnitPrices };
      if (price === null || !Number.isFinite(price) || price < 0) {
        delete next[itemId];
      } else {
        next[itemId] = Math.round(price);
      }
      return { customUnitPrices: next };
    });
  },

  resetAllCustomUnitPrices: () => {
    get().pushHistorySnapshot();
    set((state) => ({
      customUnitPrices: {},
      furnitures: state.furnitures.map((f) => ({ ...f, customPrice: null })),
    }));
  },

  applyDesignStyle: (styleId) => {
    const state = get();
    state.pushHistorySnapshot();

    if (styleId === 'default') {
      set({ designStyle: 'default' });
      return;
    }

    const preset = getDesignStylePreset(styleId);
    if (!preset) return;

    // Assign accent wall to focal interior/feature walls (about 1 out of 3 walls without doors)
    let accentAssigned = 0;
    const styledWalls = state.walls.map((w, idx) => {
      const hasDoor = w.openings.some((o) => o.type === 'door');
      const useAccent = !hasDoor && (idx % 4 === 2 || (accentAssigned === 0 && idx === state.walls.length - 1));
      if (useAccent) accentAssigned += 1;
      return {
        ...w,
        materialId: useAccent ? preset.accentWallMaterialId : preset.primaryWallMaterialId,
      };
    });

    const ceilingMatObj = MATERIAL_CATALOG.find((m) => m.id === preset.ceilingMaterialId);
    const defaultDrop = ceilingMatObj?.defaultDropCm ?? 12;

    const styledRooms = state.rooms.map((r, idx) => ({
      ...r,
      floorMaterialId:
        idx === 0 || idx % 2 === 0
          ? preset.primaryFloorMaterialId
          : preset.secondaryFloorMaterialId,
      ceilingMaterialId: preset.ceilingMaterialId,
      ceilingDropCm: defaultDrop,
    }));

    const styledFurnitures = state.furnitures.map((f) => ({
      ...f,
      colorHex:
        f.shapeType !== 'custom_glb' && preset.furnitureColors[f.shapeType]
          ? preset.furnitureColors[f.shapeType]
          : f.colorHex,
    }));

    set({
      designStyle: styleId,
      walls: styledWalls,
      rooms: styledRooms,
      furnitures: styledFurnitures,
    });
  },

  moveCorner: (id, x, y) => {
    // Orthogonal snap to nearby corner x or y within 10cm
    const { corners } = get();
    let snappedX = Math.round(x / 5) * 5;
    let snappedY = Math.round(y / 5) * 5;

    for (const c of corners) {
      if (c.id === id) continue;
      if (Math.abs(c.x - snappedX) <= 10) snappedX = c.x;
      if (Math.abs(c.y - snappedY) <= 10) snappedY = c.y;
    }

    set((state) => ({
      corners: state.corners.map((c) =>
        c.id === id ? { ...c, x: snappedX, y: snappedY } : c
      ),
    }));
  },

  addWallWithCorners: (x1, y1, x2, y2) => {
    const state = get();
    const SNAP_DIST = 20;

    const findOrCreateCorner = (x: number, y: number, list: Corner[]): { corner: Corner; list: Corner[] } => {
      for (const c of list) {
        if (Math.hypot(c.x - x, c.y - y) <= SNAP_DIST) {
          return { corner: c, list };
        }
      }
      const newCorner: Corner = {
        id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        x: Math.round(x / 5) * 5,
        y: Math.round(y / 5) * 5,
      };
      return { corner: newCorner, list: [...list, newCorner] };
    };

    const res1 = findOrCreateCorner(x1, y1, state.corners);
    const res2 = findOrCreateCorner(x2, y2, res1.list);

    if (res1.corner.id === res2.corner.id) return;

    state.pushHistorySnapshot();

    const preset = getDesignStylePreset(state.designStyle);
    const newWall: Wall = {
      id: `w_${Date.now()}`,
      startCornerId: res1.corner.id,
      endCornerId: res2.corner.id,
      thicknessCm: 15,
      materialId: preset ? preset.primaryWallMaterialId : 'wall_warm_white',
      openings: [],
    };

    // Automatic closed-room detection via BFS shortest path in existing wall graph
    let nextRooms = state.rooms;
    const adj = new Map<string, string[]>();
    for (const w of state.walls) {
      if (!adj.has(w.startCornerId)) adj.set(w.startCornerId, []);
      if (!adj.has(w.endCornerId)) adj.set(w.endCornerId, []);
      adj.get(w.startCornerId)!.push(w.endCornerId);
      adj.get(w.endCornerId)!.push(w.startCornerId);
    }

    const startId = res1.corner.id;
    const targetId = res2.corner.id;
    if (adj.has(startId) && adj.has(targetId)) {
      const queue: string[][] = [[startId]];
      const visited = new Set<string>([startId]);
      let foundCycle: string[] | null = null;

      while (queue.length > 0 && !foundCycle) {
        const path = queue.shift()!;
        const last = path[path.length - 1];
        for (const nb of adj.get(last) || []) {
          if (nb === targetId && path.length >= 2) {
            foundCycle = [...path, targetId];
            break;
          }
          if (!visited.has(nb) && path.length < 10) {
            visited.add(nb);
            queue.push([...path, nb]);
          }
        }
      }

      if (foundCycle && foundCycle.length >= 3) {
        const areaCm2 = getPolygonAreaCm2(foundCycle, res2.list);
        const sig = [...foundCycle].sort().join('|');
        const alreadyExists = state.rooms.some(
          (r) => [...r.cornerIds].sort().join('|') === sig
        );
        if (areaCm2 >= 10000 && !alreadyExists) {
          const ceilMatId = preset ? preset.ceilingMaterialId : 'ceiling_flat_white';
          const ceilMat = MATERIAL_CATALOG.find((m) => m.id === ceilMatId);
          const autoRoom: Room = {
            id: `r_auto_${Date.now()}`,
            name: `房間 ${state.rooms.length + 1}`,
            cornerIds: foundCycle,
            floorMaterialId: preset ? preset.primaryFloorMaterialId : 'floor_oak_wood',
            ceilingMaterialId: ceilMatId,
            ceilingDropCm: ceilMat?.defaultDropCm ?? 12,
          };
          nextRooms = [...state.rooms, autoRoom];
        }
      }
    }

    set({
      corners: res2.list,
      walls: [...state.walls, newWall],
      rooms: nextRooms,
      selectedElement: { type: 'wall', id: newWall.id },
      activeTool: 'select',
    });
  },

  addRoomFromPoints: (points, name) => {
    if (points.length < 3) return;
    const state = get();
    const SNAP_DIST = 22;

    let nextCorners = [...state.corners];
    const cornerIds: string[] = [];

    for (const pt of points) {
      let matchedId: string | null = null;
      for (const c of nextCorners) {
        if (Math.hypot(c.x - pt.x, c.y - pt.y) <= SNAP_DIST) {
          matchedId = c.id;
          break;
        }
      }
      if (!matchedId) {
        const newCorner: Corner = {
          id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          x: Math.round(pt.x / 5) * 5,
          y: Math.round(pt.y / 5) * 5,
        };
        nextCorners.push(newCorner);
        matchedId = newCorner.id;
      }
      if (cornerIds.length === 0 || cornerIds[cornerIds.length - 1] !== matchedId) {
        cornerIds.push(matchedId);
      }
    }

    if (cornerIds.length >= 3 && cornerIds[0] === cornerIds[cornerIds.length - 1]) {
      cornerIds.pop();
    }
    if (cornerIds.length < 3) return;
    if (getPolygonAreaCm2(cornerIds, nextCorners) < 2500) return;

    state.pushHistorySnapshot();
    const preset = getDesignStylePreset(state.designStyle);
    const ceilMatId = preset ? preset.ceilingMaterialId : 'ceiling_flat_white';
    const ceilMat = MATERIAL_CATALOG.find((m) => m.id === ceilMatId);

    const newRoom: Room = {
      id: `r_${Date.now()}`,
      name: (name || '').trim() || `新房間區域 ${state.rooms.length + 1}`,
      cornerIds,
      floorMaterialId: preset ? preset.primaryFloorMaterialId : 'floor_oak_wood',
      ceilingMaterialId: ceilMatId,
      ceilingDropCm: ceilMat?.defaultDropCm ?? 12,
    };

    set({
      corners: nextCorners,
      rooms: [...state.rooms, newRoom],
      selectedElement: { type: 'room', id: newRoom.id },
      activeTool: 'select',
    });
  },

  deleteSelected: () => {
    const { selectedElement, walls, rooms, furnitures, pushHistorySnapshot } = get();
    if (!selectedElement) return;

    if (selectedElement.type === 'furniture') {
      pushHistorySnapshot();
      set({
        furnitures: furnitures.filter((f) => f.instanceId !== selectedElement.id),
        selectedElement: null,
      });
    } else if (selectedElement.type === 'wall') {
      pushHistorySnapshot();
      set({
        walls: walls.filter((w) => w.id !== selectedElement.id),
        selectedElement: null,
      });
    } else if (selectedElement.type === 'room') {
      pushHistorySnapshot();
      set({
        rooms: rooms.filter((r) => r.id !== selectedElement.id),
        selectedElement: null,
      });
    } else if (selectedElement.type === 'opening') {
      pushHistorySnapshot();
      set({
        walls: walls.map((w) =>
          w.id === selectedElement.wallId
            ? {
              ...w,
              openings: w.openings.filter((o) => o.id !== selectedElement.openingId),
            }
            : w
        ),
        selectedElement: null,
      });
    }
  },

  updateWallMaterial: (wallId, materialId) => {
    get().pushHistorySnapshot();
    set((state) => ({
      walls: state.walls.map((w) => (w.id === wallId ? { ...w, materialId } : w)),
    }));
  },

  updateAllWallsMaterial: (materialId) => {
    get().pushHistorySnapshot();
    set((state) => ({
      walls: state.walls.map((w) => ({ ...w, materialId })),
    }));
  },

  updateRoomFloorMaterial: (roomId, floorMaterialId) => {
    get().pushHistorySnapshot();
    set((state) => ({
      rooms: state.rooms.map((r) =>
        r.id === roomId ? { ...r, floorMaterialId } : r
      ),
    }));
  },

  updateRoomCeilingMaterial: (roomId, ceilingMaterialId) => {
    get().pushHistorySnapshot();
    const mat = MATERIAL_CATALOG.find((m) => m.id === ceilingMaterialId);
    const defaultDrop = mat?.defaultDropCm ?? 12;
    set((state) => ({
      rooms: state.rooms.map((r) =>
        r.id === roomId
          ? { ...r, ceilingMaterialId, ceilingDropCm: defaultDrop }
          : r
      ),
    }));
  },

  updateAllRoomsCeilingMaterial: (ceilingMaterialId) => {
    get().pushHistorySnapshot();
    const mat = MATERIAL_CATALOG.find((m) => m.id === ceilingMaterialId);
    const defaultDrop = mat?.defaultDropCm ?? 12;
    set((state) => ({
      rooms: state.rooms.map((r) => ({
        ...r,
        ceilingMaterialId,
        ceilingDropCm: defaultDrop,
      })),
    }));
  },

  updateRoomCeilingDrop: (roomId, dropCm) => {
    get().pushHistorySnapshot(undefined, `ceilDrop_${roomId}`);
    const clamped = Math.max(0, Math.min(60, Math.round(dropCm)));
    set((state) => ({
      rooms: state.rooms.map((r) =>
        r.id === roomId ? { ...r, ceilingDropCm: clamped } : r
      ),
    }));
  },

  updateRoomLightsCount: (roomId, count) => {
    get().pushHistorySnapshot(undefined, `lights_${roomId}`);
    const clamped = Math.max(0, Math.min(40, Math.round(count)));
    set((state) => ({
      rooms: state.rooms.map((r) =>
        r.id === roomId ? { ...r, recessedLightsCount: clamped } : r
      ),
    }));
  },

  updateRoomName: (roomId, name) => {
    get().pushHistorySnapshot(undefined, `roomName_${roomId}`);
    set((state) => ({
      rooms: state.rooms.map((r) => (r.id === roomId ? { ...r, name } : r)),
    }));
  },

  addOpeningToWall: (wallId, type, offsetFromStartCm) => {
    get().pushHistorySnapshot();
    const newOpening: WallOpening = {
      id: `op_${Date.now()}`,
      type,
      offsetFromStartCm: Math.max(20, Math.round(offsetFromStartCm)),
      widthCm: type === 'door' ? 90 : 140,
      heightCm: type === 'door' ? 210 : 120,
      elevationCm: type === 'door' ? 0 : 90,
    };

    set((state) => ({
      walls: state.walls.map((w) =>
        w.id === wallId ? { ...w, openings: [...w.openings, newOpening] } : w
      ),
      selectedElement: { type: 'opening', wallId, openingId: newOpening.id },
      activeTool: 'select',
    }));
  },

  updateOpening: (wallId, openingId, patch) => {
    get().pushHistorySnapshot(undefined, `opening_${openingId}`);
    set((state) => ({
      walls: state.walls.map((w) =>
        w.id === wallId
          ? {
            ...w,
            openings: w.openings.map((o) =>
              o.id === openingId ? { ...o, ...patch } : o
            ),
          }
          : w
      ),
    }));
  },

  addFurnitureFromCatalog: (catalogId) => {
    const item = FURNITURE_CATALOG.find((c) => c.id === catalogId);
    if (!item) return;
    get().pushHistorySnapshot();
    const preset = getDesignStylePreset(get().designStyle);

    const newInstance: PlacedFurniture = {
      instanceId: `f_${Date.now()}`,
      catalogId: item.id,
      name: item.name,
      shapeType: item.shapeType,
      position: { x: 0, z: 0 },
      rotationYDeg: 0,
      dimensionsCm: { ...item.defaultDimensionsCm },
      colorHex:
        preset && item.shapeType !== 'custom_glb'
          ? preset.furnitureColors[item.shapeType]
          : item.defaultColorHex,
      customPrice: null,
    };

    set((state) => ({
      furnitures: [...state.furnitures, newInstance],
      selectedElement: { type: 'furniture', id: newInstance.instanceId },
    }));
  },

  moveFurniture: (instanceId, x, z) =>
    set((state) => ({
      furnitures: state.furnitures.map((f) =>
        f.instanceId === instanceId
          ? {
            ...f,
            position: {
              x: Math.round(x / 5) * 5,
              z: Math.round(z / 5) * 5,
            },
          }
          : f
      ),
    })),

  rotateFurniture: (instanceId, deltaDeg = 45) => {
    get().pushHistorySnapshot();
    set((state) => ({
      furnitures: state.furnitures.map((f) =>
        f.instanceId === instanceId
          ? { ...f, rotationYDeg: (f.rotationYDeg + deltaDeg) % 360 }
          : f
      ),
    }));
  },

  updateFurnitureDimensions: (instanceId, dims) => {
    get().pushHistorySnapshot(undefined, `furnDim_${instanceId}`);
    set((state) => ({
      furnitures: state.furnitures.map((f) =>
        f.instanceId === instanceId
          ? { ...f, dimensionsCm: { ...f.dimensionsCm, ...dims } }
          : f
      ),
    }));
  },

  updateFurnitureColor: (instanceId, colorHex) => {
    get().pushHistorySnapshot();
    set((state) => ({
      furnitures: state.furnitures.map((f) =>
        f.instanceId === instanceId ? { ...f, colorHex } : f
      ),
    }));
  },

  updateFurnitureCustomPrice: (instanceId, customPrice) => {
    get().pushHistorySnapshot(undefined, `furnPrice_${instanceId}`);
    set((state) => ({
      furnitures: state.furnitures.map((f) =>
        f.instanceId === instanceId ? { ...f, customPrice } : f
      ),
    }));
  },

  applyPresetLayout: (preset, customData) => {
    get().pushHistorySnapshot();
    if (preset === 'ai_detected' && customData) {
      set({
        corners: customData.corners,
        walls: customData.walls,
        rooms: customData.rooms,
        furnitures: customData.furnitures ?? [],
        selectedElement: null,
      });
      return;
    }

    if (preset === 'studio') {
      set({
        projectTitle: '10坪現代單身套房改造',
        corners: [
          { id: 's1', x: -260, y: -220 },
          { id: 's2', x: 260, y: -220 },
          { id: 's3', x: 260, y: 220 },
          { id: 's4', x: -260, y: 220 },
        ],
        walls: [
          {
            id: 'sw1',
            startCornerId: 's1',
            endCornerId: 's2',
            thicknessCm: 15,
            materialId: 'wall_art_cement',
            openings: [
              {
                id: 'sop1',
                type: 'window',
                offsetFromStartCm: 160,
                widthCm: 200,
                heightCm: 140,
                elevationCm: 80,
              },
            ],
          },
          {
            id: 'sw2',
            startCornerId: 's2',
            endCornerId: 's3',
            thicknessCm: 15,
            materialId: 'wall_warm_white',
            openings: [],
          },
          {
            id: 'sw3',
            startCornerId: 's3',
            endCornerId: 's4',
            thicknessCm: 15,
            materialId: 'wall_warm_white',
            openings: [
              {
                id: 'sop2',
                type: 'door',
                offsetFromStartCm: 70,
                widthCm: 95,
                heightCm: 210,
                elevationCm: 0,
              },
            ],
          },
          {
            id: 'sw4',
            startCornerId: 's4',
            endCornerId: 's1',
            thicknessCm: 15,
            materialId: 'wall_milk_tea',
            openings: [],
          },
        ],
        rooms: [
          {
            id: 'sr1',
            name: '開放式起居臥眠區',
            cornerIds: ['s1', 's2', 's3', 's4'],
            floorMaterialId: 'floor_walnut_wood',
          },
        ],
        furnitures: [
          {
            instanceId: 'sf1',
            catalogId: 'cat_bed_double',
            name: '標準雙人床架＋獨立筒床墊 (5x6.2尺)',
            shapeType: 'bed',
            position: { x: 130, z: -100 },
            rotationYDeg: 0,
            dimensionsCm: { width: 155, depth: 195, height: 95 },
            colorHex: '#E5E0D8',
            customPrice: null,
          },
          {
            instanceId: 'sf2',
            catalogId: 'cat_sofa_3seat',
            name: '北歐三人座亞麻布沙發',
            shapeType: 'sofa',
            position: { x: -120, z: -130 },
            rotationYDeg: 0,
            dimensionsCm: { width: 200, depth: 90, height: 82 },
            colorHex: '#8E979E',
            customPrice: null,
          },
          {
            instanceId: 'sf3',
            catalogId: 'cat_wardrobe_sliding',
            name: '頂天系統衣櫃（連工帶料）',
            shapeType: 'wardrobe',
            position: { x: 130, z: 170 },
            rotationYDeg: 180,
            dimensionsCm: { width: 180, depth: 60, height: 240 },
            colorHex: '#EFECE6',
            customPrice: null,
          },
        ],
        selectedElement: null,
      });
    } else {
      set({
        projectTitle: '新成屋兩房一廳裝潢規劃',
        corners: INITIAL_TWO_BEDROOM.corners,
        walls: INITIAL_TWO_BEDROOM.walls,
        rooms: INITIAL_TWO_BEDROOM.rooms,
        furnitures: INITIAL_TWO_BEDROOM.furnitures,
        selectedElement: null,
      });
    }
  },
}));

