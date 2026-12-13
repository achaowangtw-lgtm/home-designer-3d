export type PricingTier = 'budget' | 'standard' | 'premium';

export type DesignStyleId =
  | 'default'
  | 'nordic'
  | 'greek'
  | 'japanese'
  | 'korean'
  | 'chinese'
  | 'taiwanese';

export interface DesignStylePreset {
  id: Exclude<DesignStyleId, 'default'>;
  name: string;
  subtitle: string;
  swatches: string[];
  badgeClass: string;
  primaryWallMaterialId: string;
  accentWallMaterialId: string;
  primaryFloorMaterialId: string;
  secondaryFloorMaterialId: string;
  ceilingMaterialId: string;
  furnitureColors: {
    sofa: string;
    bed: string;
    wardrobe: string;
    table: string;
    tv_stand: string;
    desk: string;
    bookshelf: string;
    cabinet: string;
    l_kitchen: string;
    fridge: string;
    tv: string;
    washer: string;
    ac: string;
    massage_chair: string;
    curtain: string;
    plant: string;
  };
  scene3D: {
    backgroundHex: string;
    ambientColor: string;
    ambientIntensity: number;
    sunColor: string;
    sunIntensity: number;
    woodTintHex: string;
    metalAccentHex: string;
    wallRoughness: number;
    floorRoughness: number;
  };
}

export interface Corner {
  id: string;
  x: number; // cm in world space
  y: number; // cm in world space
}

export interface WallOpening {
  id: string;
  type: 'door' | 'window';
  offsetFromStartCm: number; // distance from startCorner along the wall
  widthCm: number;
  heightCm: number;
  elevationCm: number; // 0 for door, ~90 for window
}

export interface Wall {
  id: string;
  startCornerId: string;
  endCornerId: string;
  thicknessCm: number;
  materialId: string;
  openings: WallOpening[];
}

export interface Room {
  id: string;
  name: string;
  cornerIds: string[];
  floorMaterialId: string;
  ceilingMaterialId?: string;
  ceilingDropCm?: number;
  recessedLightsCount?: number;
}

export interface FurnitureCatalogItem {
  id: string;
  category: 'living_room' | 'bedroom' | 'dining' | 'storage' | 'kitchen' | 'study' | 'appliance';
  categoryLabel: string;
  name: string;
  shapeType:
  | 'sofa'
  | 'bed'
  | 'wardrobe'
  | 'table'
  | 'tv_stand'
  | 'desk'
  | 'plant'
  | 'l_kitchen'
  | 'bookshelf'
  | 'cabinet'
  | 'fridge'
  | 'tv'
  | 'washer'
  | 'ac'
  | 'massage_chair'
  | 'curtain'
  | 'custom_glb';
  defaultDimensionsCm: {
    width: number;
    depth: number;
    height: number;
  };
  defaultColorHex: string;
  priceTiers: Record<PricingTier, number>;
}

export interface PlacedFurniture {
  instanceId: string;
  catalogId: string;
  name: string;
  shapeType: FurnitureCatalogItem['shapeType'];
  position: { x: number; z: number }; // cm in world space (x, z corresponds to 2D x, y)
  rotationYDeg: number;
  dimensionsCm: {
    width: number;
    depth: number;
    height: number;
  };
  colorHex: string;
  customPrice: number | null; // null means use current pricingTier from catalog
  modelUrl?: string; // external or uploaded .glb/.gltf URL for custom_glb
}

export interface MaterialCatalogItem {
  id: string;
  targetType: 'wall' | 'floor' | 'baseboard' | 'ceiling';
  name: string;
  unit: 'ping' | 'meter';
  unitLabel: string;
  colorHex: string;
  patternType?: 'solid' | 'wood' | 'tile' | 'concrete' | 'tatami' | 'terrazzo' | 'cove' | 'slat' | 'track';
  defaultDropCm?: number;
  unitPriceTiers: Record<PricingTier, number>;
}

export type EditorTool =
  | 'select'
  | 'draw_wall'
  | 'draw_room'
  | 'add_door'
  | 'add_window'
  | 'calibrate_scale';

export type ViewMode = 'split' | '2d' | '3d';

export interface DesignVersionSnapshot {
  id: string;
  versionName: string;
  savedAt: string;
  projectTitle: string;
  designStyle?: DesignStyleId;
  ceilingHeightCm: number;
  pricingTier: PricingTier;
  includeProtectionAndCleanup: boolean;
  includeBasicElectrical: boolean;
  customUnitPrices?: Record<string, number>;
  corners: Corner[];
  walls: Wall[];
  rooms: Room[];
  furnitures: PlacedFurniture[];
  summary: {
    totalFloorPing: number;
    totalWallPaintPing: number;
    hardDecorationTotal: number;
    softFurnitureTotal: number;
    grandTotal: number;
    furnitureCount: number;
  };
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export interface CustomGlbModelItem {
  id: string;
  name: string;
  category: string;
  modelUrl: string;
  defaultDimensionsCm: {
    width: number;
    depth: number;
    height: number;
  };
  defaultPrice: number;
}

export interface PartnerDesigner {
  id: string;
  name: string;
  role: string;
  location: string;
  rating: number;
  completedProjects: number;
  styles: DesignStyleId[];
  pricePerPingRange: string;
  highlights: string[];
  avatarColor: string;
  isStyleMatch?: boolean;
}

export interface DesignerInquiryRecord {
  id: string;
  designer_id: string;
  designer_name: string;
  project_title: string;
  design_style: string;
  floor_ping: number;
  estimated_budget: number;
  contact_name: string;
  notes: string;
  status: string;
  created_at: string | null;
}


