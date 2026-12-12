import {
  Corner,
  PlacedFurniture,
  PricingTier,
  Room,
  Wall,
} from '@/types/designer';
import { FURNITURE_CATALOG, MATERIAL_CATALOG } from '@/data/catalog';

// 1 坪 = 3.305785 m² = 33,057.85 cm²
const CM2_PER_PING = 33057.85;

export function getWallLengthCm(wall: Wall, corners: Corner[]): number {
  const c1 = corners.find((c) => c.id === wall.startCornerId);
  const c2 = corners.find((c) => c.id === wall.endCornerId);
  if (!c1 || !c2) return 0;
  return Math.hypot(c2.x - c1.x, c2.y - c1.y);
}

export function getPolygonAreaCm2(cornerIds: string[], corners: Corner[]): number {
  const pts = cornerIds
    .map((id) => corners.find((c) => c.id === id))
    .filter((c): c is Corner => Boolean(c));
  if (pts.length < 3) return 0;

  // Shoelace formula
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    sum += p1.x * p2.y - p2.x * p1.y;
  }
  return Math.abs(sum) / 2;
}

export interface CostBreakdownItem {
  id: string;
  category: 'floor' | 'wall' | 'ceiling' | 'base' | 'furniture';
  categoryLabel: string;
  name: string;
  quantity: number;
  unitLabel: string;
  unitPrice: number;
  defaultUnitPrice: number;
  isCustomPrice: boolean;
  subtotal: number;
}

export interface BudgetSummary {
  totalFloorPing: number;
  totalWallPaintPing: number;
  totalBaseboardMeters: number;
  hardDecorationTotal: number;
  softFurnitureTotal: number;
  grandTotal: number;
  items: CostBreakdownItem[];
}

export function calculateProjectBudget(params: {
  corners: Corner[];
  walls: Wall[];
  rooms: Room[];
  furnitures: PlacedFurniture[];
  ceilingHeightCm: number;
  pricingTier: PricingTier;
  includeProtectionAndCleanup: boolean;
  includeBasicElectrical: boolean;
  customUnitPrices?: Record<string, number>;
}): BudgetSummary {
  const {
    corners,
    walls,
    rooms,
    furnitures,
    ceilingHeightCm,
    pricingTier,
    includeProtectionAndCleanup,
    includeBasicElectrical,
    customUnitPrices = {},
  } = params;

  const resolveUnitPrice = (itemId: string, defaultUnitPrice: number) => {
    const custom = customUnitPrices[itemId];
    if (typeof custom === 'number' && Number.isFinite(custom) && custom >= 0) {
      return { unitPrice: custom, defaultUnitPrice, isCustomPrice: true };
    }
    return { unitPrice: defaultUnitPrice, defaultUnitPrice, isCustomPrice: false };
  };

  const items: CostBreakdownItem[] = [];
  let totalFloorPing = 0;
  let totalWallPaintPing = 0;
  let totalBaseboardMeters = 0;

  // 1. Rooms floor area & cost
  for (const room of rooms) {
    const areaCm2 = getPolygonAreaCm2(room.cornerIds, corners);
    const ping = Number((areaCm2 / CM2_PER_PING).toFixed(2));
    totalFloorPing += ping;

    const mat =
      MATERIAL_CATALOG.find((m) => m.id === room.floorMaterialId) ||
      MATERIAL_CATALOG.find((m) => m.targetType === 'floor')!;
    const itemId = `floor_${room.id}`;
    const { unitPrice, defaultUnitPrice, isCustomPrice } = resolveUnitPrice(
      itemId,
      mat.unitPriceTiers[pricingTier]
    );
    const subtotal = Math.round(ping * unitPrice);

    items.push({
      id: itemId,
      category: 'floor',
      categoryLabel: '地坪工程',
      name: `${room.name} — ${mat.name}`,
      quantity: ping,
      unitLabel: '坪',
      unitPrice,
      defaultUnitPrice,
      isCustomPrice,
      subtotal,
    });

    // 1b. Room ceiling decoration & lighting fixtures
    const ceilMat =
      MATERIAL_CATALOG.find((m) => m.id === (room.ceilingMaterialId || 'ceiling_flat_white')) ||
      MATERIAL_CATALOG.find((m) => m.targetType === 'ceiling')!;
    const ceilItemId = `ceiling_${room.id}`;
    const ceilPrice = resolveUnitPrice(ceilItemId, ceilMat.unitPriceTiers[pricingTier]);
    items.push({
      id: ceilItemId,
      category: 'ceiling',
      categoryLabel: '天花板與燈具',
      name: `${room.name} — ${ceilMat.name}`,
      quantity: ping,
      unitLabel: '坪',
      unitPrice: ceilPrice.unitPrice,
      defaultUnitPrice: ceilPrice.defaultUnitPrice,
      isCustomPrice: ceilPrice.isCustomPrice,
      subtotal: Math.round(ping * ceilPrice.unitPrice),
    });

    const autoLights = Math.max(2, Math.round(ping * 1.6));
    const lightsCount =
      typeof room.recessedLightsCount === 'number'
        ? Math.max(0, Math.round(room.recessedLightsCount))
        : autoLights;
    if (lightsCount > 0) {
      const lightItemId = `lighting_${room.id}`;
      const defaultLightUnit =
        pricingTier === 'budget' ? 650 : pricingTier === 'standard' ? 1100 : 2200;
      const lightPrice = resolveUnitPrice(lightItemId, defaultLightUnit);
      items.push({
        id: lightItemId,
        category: 'ceiling',
        categoryLabel: '天花板與燈具',
        name: `${room.name} — 天花板嵌燈／主燈安裝與燈具`,
        quantity: lightsCount,
        unitLabel: '盞',
        unitPrice: lightPrice.unitPrice,
        defaultUnitPrice: lightPrice.defaultUnitPrice,
        isCustomPrice: lightPrice.isCustomPrice,
        subtotal: Math.round(lightsCount * lightPrice.unitPrice),
      });
    }
  }

  // 2. Walls paint area (group by material; account for average ceiling drop)
  const avgCeilingDropCm =
    rooms.length > 0
      ? rooms.reduce((acc, r) => {
          const cm = MATERIAL_CATALOG.find(
            (m) => m.id === (r.ceilingMaterialId || 'ceiling_flat_white')
          );
          const drop = r.ceilingDropCm ?? cm?.defaultDropCm ?? 12;
          return acc + drop;
        }, 0) / rooms.length
      : 0;
  const effectiveWallHeightCm = Math.max(180, ceilingHeightCm - avgCeilingDropCm);

  const wallAreaByMaterial = new Map<string, number>();
  for (const wall of walls) {
    const lengthCm = getWallLengthCm(wall, corners);
    const grossAreaCm2 = lengthCm * effectiveWallHeightCm;
    const openingsAreaCm2 = wall.openings.reduce(
      (acc, op) => acc + op.widthCm * op.heightCm,
      0
    );
    const netSingleSideCm2 = Math.max(0, grossAreaCm2 - openingsAreaCm2);

    // Paint area calculation (interior wall face)
    const prev = wallAreaByMaterial.get(wall.materialId) || 0;
    wallAreaByMaterial.set(wall.materialId, prev + netSingleSideCm2);

    // Baseboard length (wall length minus door openings)
    const doorWidthsCm = wall.openings
      .filter((op) => op.type === 'door')
      .reduce((acc, op) => acc + op.widthCm, 0);
    totalBaseboardMeters += Math.max(0, lengthCm - doorWidthsCm) / 100;
  }

  wallAreaByMaterial.forEach((areaCm2, matId) => {
    const ping = Number((areaCm2 / CM2_PER_PING).toFixed(2));
    if (ping <= 0) return;
    totalWallPaintPing += ping;

    const mat =
      MATERIAL_CATALOG.find((m) => m.id === matId) ||
      MATERIAL_CATALOG.find((m) => m.targetType === 'wall')!;
    const itemId = `wall_${matId}`;
    const { unitPrice, defaultUnitPrice, isCustomPrice } = resolveUnitPrice(
      itemId,
      mat.unitPriceTiers[pricingTier]
    );
    const subtotal = Math.round(ping * unitPrice);

    items.push({
      id: itemId,
      category: 'wall',
      categoryLabel: '牆面塗裝',
      name: mat.name,
      quantity: ping,
      unitLabel: '坪',
      unitPrice,
      defaultUnitPrice,
      isCustomPrice,
      subtotal,
    });
  });

  // 3. Baseboard & optional basic engineering
  totalBaseboardMeters = Number(totalBaseboardMeters.toFixed(1));
  const baseboardMat = MATERIAL_CATALOG.find((m) => m.targetType === 'baseboard')!;
  if (totalBaseboardMeters > 0) {
    const itemId = 'baseboard_all';
    const { unitPrice, defaultUnitPrice, isCustomPrice } = resolveUnitPrice(
      itemId,
      baseboardMat.unitPriceTiers[pricingTier]
    );
    items.push({
      id: itemId,
      category: 'base',
      categoryLabel: '基礎收邊與工程',
      name: baseboardMat.name,
      quantity: totalBaseboardMeters,
      unitLabel: '公尺',
      unitPrice,
      defaultUnitPrice,
      isCustomPrice,
      subtotal: Math.round(totalBaseboardMeters * unitPrice),
    });
  }

  const effectivePing = Number(totalFloorPing.toFixed(1));
  if (effectivePing > 0 && includeProtectionAndCleanup) {
    const defaultVal = pricingTier === 'budget' ? 900 : pricingTier === 'standard' ? 1200 : 1800;
    const itemId = 'eng_protection';
    const { unitPrice, defaultUnitPrice, isCustomPrice } = resolveUnitPrice(itemId, defaultVal);
    items.push({
      id: itemId,
      category: 'base',
      categoryLabel: '基礎收邊與工程',
      name: '全室地面保護工程與完工粗細清運',
      quantity: effectivePing,
      unitLabel: '坪',
      unitPrice,
      defaultUnitPrice,
      isCustomPrice,
      subtotal: Math.round(effectivePing * unitPrice),
    });
  }

  if (effectivePing > 0 && includeBasicElectrical) {
    const defaultVal = pricingTier === 'budget' ? 1800 : pricingTier === 'standard' ? 2800 : 4500;
    const itemId = 'eng_electrical';
    const { unitPrice, defaultUnitPrice, isCustomPrice } = resolveUnitPrice(itemId, defaultVal);
    items.push({
      id: itemId,
      category: 'base',
      categoryLabel: '基礎收邊與工程',
      name: '基礎水電插座微調與全室燈具安裝迴路',
      quantity: effectivePing,
      unitLabel: '坪',
      unitPrice,
      defaultUnitPrice,
      isCustomPrice,
      subtotal: Math.round(effectivePing * unitPrice),
    });
  }

  // 4. Soft furniture & system cabinets
  for (const furn of furnitures) {
    const catalogItem = FURNITURE_CATALOG.find((c) => c.id === furn.catalogId);
    const basePrice = catalogItem ? catalogItem.priceTiers[pricingTier] : 10000;
    // Scale price slightly if user stretched wardrobe/sofa width significantly
    const widthScale = catalogItem
      ? furn.dimensionsCm.width / catalogItem.defaultDimensionsCm.width
      : 1;
    const autoScaledPrice = Math.round((basePrice * (0.4 + 0.6 * widthScale)) / 100) * 100;
    const isCustomPrice = furn.customPrice !== null;
    const unitPrice = isCustomPrice ? furn.customPrice! : autoScaledPrice;

    items.push({
      id: `furn_${furn.instanceId}`,
      category: 'furniture',
      categoryLabel: '軟裝家具與系統櫃',
      name: `${furn.name} (${furn.dimensionsCm.width}x${furn.dimensionsCm.depth}x${furn.dimensionsCm.height}cm)`,
      quantity: 1,
      unitLabel: '件',
      unitPrice,
      defaultUnitPrice: autoScaledPrice,
      isCustomPrice,
      subtotal: unitPrice,
    });
  }

  const hardDecorationTotal = items
    .filter((i) => i.category !== 'furniture')
    .reduce((acc, i) => acc + i.subtotal, 0);

  const softFurnitureTotal = items
    .filter((i) => i.category === 'furniture')
    .reduce((acc, i) => acc + i.subtotal, 0);

  return {
    totalFloorPing: Number(totalFloorPing.toFixed(2)),
    totalWallPaintPing: Number(totalWallPaintPing.toFixed(2)),
    totalBaseboardMeters,
    hardDecorationTotal,
    softFurnitureTotal,
    grandTotal: hardDecorationTotal + softFurnitureTotal,
    items,
  };
}

