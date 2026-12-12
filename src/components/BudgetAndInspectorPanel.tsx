'use client';

import React, { useMemo, useState } from 'react';
import { useDesignerStore } from '@/store/useDesignerStore';
import {
  FURNITURE_CATALOG,
  MATERIAL_CATALOG,
  PRICING_TIER_LABELS,
} from '@/data/catalog';
import { calculateProjectBudget } from '@/utils/calculator';
import { PricingTier } from '@/types/designer';
import {
  Calculator,
  Download,
  RotateCw,
  Trash2,
  Sliders,
  CheckCircle2,
  Printer,
  Palette,
  RotateCcw,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';

function EditableUnitPriceInput({
  unitPrice,
  defaultUnitPrice,
  isCustomPrice,
  onChangePrice,
}: {
  unitPrice: number;
  defaultUnitPrice: number;
  isCustomPrice: boolean;
  onChangePrice: (price: number | null) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(String(unitPrice));

  React.useEffect(() => {
    if (!focused) {
      setDraft(String(unitPrice));
    }
  }, [unitPrice, focused]);

  return (
    <input
      type="number"
      min={0}
      step={100}
      value={focused ? draft : String(unitPrice)}
      onFocus={(e) => {
        setFocused(true);
        setDraft(String(unitPrice));
        e.target.select();
      }}
      onChange={(e) => {
        const val = e.target.value;
        setDraft(val);
        if (val.trim() === '') return;
        const parsed = Number(val);
        if (Number.isFinite(parsed) && parsed >= 0) {
          onChangePrice(Math.round(parsed));
        }
      }}
      onBlur={() => {
        setFocused(false);
        if (draft.trim() === '') {
          onChangePrice(null);
        } else {
          const parsed = Number(draft);
          if (!Number.isFinite(parsed) || parsed < 0) {
            onChangePrice(null);
          } else if (Math.round(parsed) === defaultUnitPrice && !isCustomPrice) {
            onChangePrice(null);
          }
        }
      }}
      className={`w-20 px-1.5 py-0.5 text-[11px] font-mono font-bold rounded border focus:outline-none focus:ring-1 focus:ring-blue-500 transition ${isCustomPrice
          ? 'border-amber-400 bg-amber-50 text-amber-900'
          : 'border-slate-300 bg-slate-50 text-slate-800 hover:bg-white'
        }`}
      title={`點擊可直接修改單價（目前預設：NT$ ${defaultUnitPrice.toLocaleString()}）`}
    />
  );
}

export default function BudgetAndInspectorPanel() {
  const {
    projectTitle,
    corners,
    walls,
    rooms,
    furnitures,
    ceilingHeightCm,
    pricingTier,
    selectedElement,
    includeProtectionAndCleanup,
    includeBasicElectrical,
    customUnitPrices,
    setPricingTier,
    setCeilingHeightCm,
    toggleExtraEngineering,
    setCustomItemUnitPrice,
    resetAllCustomUnitPrices,
    updateWallMaterial,
    updateAllWallsMaterial,
    updateRoomFloorMaterial,
    updateRoomCeilingMaterial,
    updateAllRoomsCeilingMaterial,
    updateRoomCeilingDrop,
    updateRoomLightsCount,
    updateRoomName,
    rotateFurniture,
    updateFurnitureDimensions,
    updateFurnitureColor,
    updateFurnitureCustomPrice,
    updateOpening,
    deleteSelected,
  } = useDesignerStore();

  const [activeTab, setActiveTab] = useState<'budget' | 'inspector'>('budget');
  const [isCollapsed, setIsCollapsed] = useState(false);

  // Automatically compute budget summary whenever geometry, materials, or furniture changes
  const budget = useMemo(
    () =>
      calculateProjectBudget({
        corners,
        walls,
        rooms,
        furnitures,
        ceilingHeightCm,
        pricingTier,
        includeProtectionAndCleanup,
        includeBasicElectrical,
        customUnitPrices,
      }),
    [
      corners,
      walls,
      rooms,
      furnitures,
      ceilingHeightCm,
      pricingTier,
      includeProtectionAndCleanup,
      includeBasicElectrical,
      customUnitPrices,
    ]
  );

  const hasAnyCustomPrice = budget.items.some((item) => item.isCustomPrice);

  // Switch to inspector automatically when user selects an object
  React.useEffect(() => {
    if (selectedElement) {
      setActiveTab('inspector');
    }
  }, [selectedElement]);

  const handleExportCSV = () => {
    const headers = ['分類', '項目名稱', '數量', '單位', '單價 (NT$)', '小計 (NT$)'];
    const rows = budget.items.map((item) => [
      item.categoryLabel,
      `"${item.name.replace(/"/g, '""')}"`,
      item.quantity,
      item.unitLabel,
      item.unitPrice,
      item.subtotal,
    ]);

    rows.push(['', '', '', '', '硬裝工程小計', budget.hardDecorationTotal]);
    rows.push(['', '', '', '', '軟裝家具小計', budget.softFurnitureTotal]);
    rows.push(['', '', '', '', '預估裝潢總預算', budget.grandTotal]);

    const csvContent =
      '\uFEFF' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectTitle}_裝潢估價單.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedWall =
    selectedElement?.type === 'wall'
      ? walls.find((w) => w.id === selectedElement.id)
      : null;

  const selectedRoom =
    selectedElement?.type === 'room'
      ? rooms.find((r) => r.id === selectedElement.id)
      : null;

  const selectedFurniture =
    selectedElement?.type === 'furniture'
      ? furnitures.find((f) => f.instanceId === selectedElement.id)
      : null;

  const selectedOpeningObj = useMemo(() => {
    if (selectedElement?.type !== 'opening') return null;
    const w = walls.find((wall) => wall.id === selectedElement.wallId);
    const op = w?.openings.find((o) => o.id === selectedElement.openingId);
    return w && op ? { wall: w, opening: op } : null;
  }, [selectedElement, walls]);

  if (isCollapsed) {
    const compactBudget =
      budget.grandTotal >= 10000
        ? `${(budget.grandTotal / 10000).toFixed(1)}萬`
        : budget.grandTotal.toLocaleString();

    return (
      <aside className="w-12 bg-white border-l border-slate-200 flex flex-col items-center py-3 gap-3 h-full select-none shrink-0 shadow-sm">
        <button
          onClick={() => setIsCollapsed(false)}
          className="p-2 rounded-lg bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 transition"
          title="展開右側估價與屬性面板"
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>

        <div className="w-6 h-px bg-slate-200" />

        <button
          onClick={() => {
            setActiveTab('budget');
            setIsCollapsed(false);
          }}
          className={`p-2 rounded-lg transition ${
            activeTab === 'budget'
              ? 'bg-blue-50 text-blue-700 border border-blue-200'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
          title={`展開即時裝潢估價看板（NT$ ${budget.grandTotal.toLocaleString()}）`}
        >
          <Calculator className="w-4 h-4" />
        </button>

        <button
          onClick={() => {
            setActiveTab('inspector');
            setIsCollapsed(false);
          }}
          className={`relative p-2 rounded-lg transition ${
            activeTab === 'inspector'
              ? 'bg-blue-50 text-blue-700 border border-blue-200'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
          title="展開材質與物件屬性"
        >
          <Sliders className="w-4 h-4" />
          {selectedElement && (
            <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-blue-600" />
          )}
        </button>

        <button
          onClick={() => {
            setActiveTab('budget');
            setIsCollapsed(false);
          }}
          className="mt-auto mb-2 px-1 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-amber-300 flex flex-col items-center gap-1.5 transition"
          title={`點擊展開估價看板 — 目前總預算 NT$ ${budget.grandTotal.toLocaleString()}`}
        >
          <span className="text-[10px] font-bold text-slate-300 [writing-mode:vertical-rl] tracking-widest">
            估價看板
          </span>
          <span className="text-[10px] font-mono font-extrabold text-amber-300">
            {compactBudget}
          </span>
        </button>
      </aside>
    );
  }

  return (
    <aside className="w-96 bg-white border-l border-slate-200 flex flex-col h-full select-none shrink-0">
      {/* Top Tabs + Collapse Button */}
      <div className="flex items-center border-b border-slate-200 bg-slate-50">
        <button
          onClick={() => setActiveTab('budget')}
          className={`flex-1 py-3 px-3 text-xs font-bold flex items-center justify-center gap-1.5 border-b-2 transition ${activeTab === 'budget'
              ? 'border-blue-600 text-blue-700 bg-white'
              : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <Calculator className="w-4 h-4" />
          <span>即時裝潢估價看板</span>
        </button>
        <button
          onClick={() => setActiveTab('inspector')}
          className={`flex-1 py-3 px-3 text-xs font-bold flex items-center justify-center gap-1.5 border-b-2 transition ${activeTab === 'inspector'
              ? 'border-blue-600 text-blue-700 bg-white'
              : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
        >
          <Sliders className="w-4 h-4" />
          <span>材質與物件屬性</span>
          {selectedElement && (
            <span className="w-2 h-2 rounded-full bg-blue-600"></span>
          )}
        </button>
        <button
          onClick={() => setIsCollapsed(true)}
          className="px-2.5 py-3 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 border-l border-slate-200 transition shrink-0"
          title="收合右側面板以放大 2D/3D 畫布空間"
        >
          <PanelRightClose className="w-4 h-4" />
        </button>
      </div>

      {/* TAB 1: Live Budget Dashboard */}
      {activeTab === 'budget' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Grand Total Hero Card */}
          <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950 text-white p-4 rounded-xl shadow-md">
            <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
              <span>預估軟硬裝總預算 ({PRICING_TIER_LABELS[pricingTier].label})</span>
              <span className="font-mono bg-white/10 px-2 py-0.5 rounded text-[11px]">
                室內約 {budget.totalFloorPing} 坪
              </span>
            </div>
            <div className="text-2xl font-extrabold tracking-tight font-mono text-amber-300">
              NT$ {budget.grandTotal.toLocaleString()}
            </div>

            <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-white/15 text-xs">
              <div>
                <div className="text-slate-400">硬裝工程小計</div>
                <div className="font-mono font-semibold text-white mt-0.5">
                  NT$ {budget.hardDecorationTotal.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-slate-400">軟裝家具與系統櫃</div>
                <div className="font-mono font-semibold text-white mt-0.5">
                  NT$ {budget.softFurnitureTotal.toLocaleString()}
                </div>
              </div>
            </div>
          </div>

          {/* Pricing Tier Switcher */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              切換用料與品牌單價檔位：
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(['budget', 'standard', 'premium'] as PricingTier[]).map((tier) => (
                <button
                  key={tier}
                  onClick={() => setPricingTier(tier)}
                  className={`py-2 px-2 rounded-lg text-xs font-bold border text-center transition ${pricingTier === tier
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                >
                  {PRICING_TIER_LABELS[tier].label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
              {PRICING_TIER_LABELS[pricingTier].desc}
            </p>
          </div>

          {/* Geometry Metrics Summary */}
          <div className="grid grid-cols-3 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-center">
            <div>
              <div className="text-[11px] text-slate-500">地坪總面積</div>
              <div className="text-xs font-bold font-mono text-slate-800 mt-0.5">
                {budget.totalFloorPing} 坪
              </div>
            </div>
            <div className="border-x border-slate-200">
              <div className="text-[11px] text-slate-500">牆面塗刷淨面積</div>
              <div className="text-xs font-bold font-mono text-slate-800 mt-0.5">
                {budget.totalWallPaintPing} 坪
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">全室樓高設定</div>
              <div className="flex items-center justify-center gap-1 mt-0.5">
                <input
                  type="number"
                  value={ceilingHeightCm}
                  onChange={(e) => setCeilingHeightCm(Number(e.target.value))}
                  className="w-14 text-center text-xs font-bold font-mono bg-white border border-slate-300 rounded px-1 py-0.5"
                />
                <span className="text-[10px] text-slate-500">cm</span>
              </div>
            </div>
          </div>

          {/* Optional Basic Engineering Checkboxes */}
          <div className="space-y-1.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div className="text-xs font-bold text-slate-700 mb-1">
              基礎施工項目勾選：
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeProtectionAndCleanup}
                onChange={() =>
                  toggleExtraEngineering('includeProtectionAndCleanup')
                }
                className="rounded text-blue-600"
              />
              <span>含全室地面保護工程與完工清潔清運</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeBasicElectrical}
                onChange={() => toggleExtraEngineering('includeBasicElectrical')}
                className="rounded text-blue-600"
              />
              <span>含基礎水電插座微調與全室燈具迴路安裝</span>
            </label>
          </div>

          {/* Detailed Itemized Table */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold text-slate-800">
                自動算量估價明細表 ({budget.items.length} 項)
              </span>
              {hasAnyCustomPrice && (
                <button
                  onClick={resetAllCustomUnitPrices}
                  className="text-[11px] font-bold text-amber-700 hover:text-amber-900 flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200"
                  title="將所有手動修改的單價恢復為目前檔位預設價格"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>全部恢復預設價</span>
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500 mb-2">
              點選任一項目的「單價」輸入框，即可依實際報價自由修改：
            </p>
            <div className="space-y-2">
              {budget.items.map((item) => (
                <div
                  key={item.id}
                  className={`p-2.5 rounded-lg border bg-white flex items-center justify-between gap-2 text-xs transition ${item.isCustomPrice
                      ? 'border-amber-300 bg-amber-50/20'
                      : 'border-slate-200 hover:border-slate-300'
                    }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${item.category === 'furniture'
                            ? 'bg-purple-100 text-purple-800'
                            : item.category === 'floor'
                              ? 'bg-amber-100 text-amber-800'
                              : item.category === 'wall'
                                ? 'bg-emerald-100 text-emerald-800'
                                : item.category === 'ceiling'
                                  ? 'bg-cyan-100 text-cyan-800'
                                  : 'bg-slate-100 text-slate-700'
                          }`}
                      >
                        {item.categoryLabel}
                      </span>
                      <span className="font-medium text-slate-800 truncate">
                        {item.name}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1.5 font-mono flex items-center flex-wrap gap-1">
                      <span>
                        {item.quantity} {item.unitLabel} × NT$
                      </span>
                      <EditableUnitPriceInput
                        unitPrice={item.unitPrice}
                        defaultUnitPrice={item.defaultUnitPrice}
                        isCustomPrice={item.isCustomPrice}
                        onChangePrice={(price) => setCustomItemUnitPrice(item.id, price)}
                      />
                      {item.isCustomPrice && (
                        <button
                          onClick={() => setCustomItemUnitPrice(item.id, null)}
                          className="text-[10px] text-amber-700 hover:text-amber-900 underline ml-0.5"
                          title={`還原預設單價 NT$ ${item.defaultUnitPrice.toLocaleString()}`}
                        >
                          還原
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="font-mono font-bold text-slate-900 shrink-0 text-right">
                    <div>NT$ {item.subtotal.toLocaleString()}</div>
                    {item.isCustomPrice && (
                      <div className="text-[10px] font-normal text-amber-700">
                        自訂價
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Object & Material Inspector */}
      {activeTab === 'inspector' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {!selectedElement && (
            <div className="text-center py-8 px-4 bg-slate-50 rounded-xl border border-dashed border-slate-300">
              <Palette className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <div className="text-xs font-bold text-slate-700">
                尚未選取任何牆面、房間或家具
              </div>
              <p className="text-xs text-slate-500 mt-1">
                請在左側 2D 平面圖或 3D 視窗中直接點擊「地板、牆壁或家具」來更換材質與修改尺寸。
              </p>

              {/* Quick Global Wall Paint Switcher */}
              <div className="mt-6 text-left">
                <div className="text-xs font-bold text-slate-700 mb-2">
                  快速一鍵更換全室牆面油漆：
                </div>
                <div className="space-y-1.5">
                  {MATERIAL_CATALOG.filter((m) => m.targetType === 'wall').map(
                    (mat) => (
                      <button
                        key={mat.id}
                        onClick={() => updateAllWallsMaterial(mat.id)}
                        className="w-full flex items-center justify-between p-2 rounded-lg border border-slate-200 bg-white hover:border-blue-500 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="w-5 h-5 rounded-full border border-slate-300 shrink-0"
                            style={{ backgroundColor: mat.colorHex }}
                          />
                          <span className="font-medium text-slate-800">
                            {mat.name}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500">
                          ${mat.unitPriceTiers[pricingTier]}/坪
                        </span>
                      </button>
                    )
                  )}
                </div>

                {/* Quick Global Ceiling Switcher */}
                <div className="text-xs font-bold text-slate-700 mt-5 mb-2">
                  快速一鍵更換全室天花板工法：
                </div>
                <div className="space-y-1.5">
                  {MATERIAL_CATALOG.filter((m) => m.targetType === 'ceiling').map(
                    (mat) => (
                      <button
                        key={mat.id}
                        onClick={() => updateAllRoomsCeilingMaterial(mat.id)}
                        className="w-full flex items-center justify-between p-2 rounded-lg border border-slate-200 bg-white hover:border-cyan-500 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-5 h-5 rounded-md border border-slate-300 shrink-0"
                            style={{ backgroundColor: mat.colorHex }}
                          />
                          <span className="font-medium text-slate-800 truncate">
                            {mat.name}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500 shrink-0 ml-1">
                          ${mat.unitPriceTiers[pricingTier]}/坪
                        </span>
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Selected Room Floor Inspector */}
          {selectedRoom && (
            <div className="space-y-4">
              <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] font-bold text-amber-800 uppercase">
                    已選取房間區域
                  </div>
                  <button
                    onClick={deleteSelected}
                    className="p-1.5 text-red-600 hover:bg-red-100 rounded-lg transition"
                    title="刪除此房間區域（不影響牆壁）"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  type="text"
                  value={selectedRoom.name}
                  onChange={(e) =>
                    updateRoomName(selectedRoom.id, e.target.value)
                  }
                  className="mt-1 w-full px-2.5 py-1.5 text-sm font-bold bg-white border border-amber-300 rounded-lg"
                />
              </div>

              <div>
                <div className="text-xs font-bold text-slate-700 mb-2">
                  選擇此房間地板材質（連工帶料）：
                </div>
                <div className="space-y-2">
                  {MATERIAL_CATALOG.filter((m) => m.targetType === 'floor').map(
                    (mat) => {
                      const active = selectedRoom.floorMaterialId === mat.id;
                      return (
                        <button
                          key={mat.id}
                          onClick={() =>
                            updateRoomFloorMaterial(selectedRoom.id, mat.id)
                          }
                          className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition ${active
                              ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600'
                              : 'border-slate-200 hover:bg-slate-50'
                            }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-6 h-6 rounded-lg border border-slate-300 shrink-0"
                              style={{ backgroundColor: mat.colorHex }}
                            />
                            <div>
                              <div className="text-xs font-bold text-slate-800">
                                {mat.name}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                NT$ {mat.unitPriceTiers[pricingTier].toLocaleString()}{' '}
                                / 坪
                              </div>
                            </div>
                          </div>
                          {active && (
                            <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                          )}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              {/* Room Ceiling & Lighting Controls */}
              <div className="pt-3 border-t border-slate-200 space-y-3">
                <div className="text-xs font-bold text-slate-700">
                  此房間屋頂／天花板裝潢工法（連工帶料）：
                </div>
                <div className="space-y-2">
                  {MATERIAL_CATALOG.filter((m) => m.targetType === 'ceiling').map(
                    (mat) => {
                      const currentCeilId =
                        selectedRoom.ceilingMaterialId || 'ceiling_flat_white';
                      const active = currentCeilId === mat.id;
                      return (
                        <button
                          key={mat.id}
                          onClick={() =>
                            updateRoomCeilingMaterial(selectedRoom.id, mat.id)
                          }
                          className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition ${
                            active
                              ? 'border-cyan-600 bg-cyan-50/60 ring-1 ring-cyan-600'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-6 h-6 rounded-lg border border-slate-300 shrink-0"
                              style={{ backgroundColor: mat.colorHex }}
                            />
                            <div>
                              <div className="text-xs font-bold text-slate-800">
                                {mat.name}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                降板約 {mat.defaultDropCm ?? 0}cm • NT${' '}
                                {mat.unitPriceTiers[pricingTier].toLocaleString()} / 坪
                              </div>
                            </div>
                          </div>
                          {active && (
                            <CheckCircle2 className="w-4 h-4 text-cyan-600 shrink-0" />
                          )}
                        </button>
                      );
                    }
                  )}
                </div>

                {/* Ceiling Drop & Recessed Lights Inputs */}
                <div className="grid grid-cols-2 gap-2.5 bg-cyan-50/50 border border-cyan-200 p-3 rounded-xl text-xs">
                  <div>
                    <label className="block text-[11px] font-bold text-cyan-900 mb-1">
                      天花板降板厚度 (cm)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={
                        selectedRoom.ceilingDropCm ??
                        MATERIAL_CATALOG.find(
                          (m) =>
                            m.id ===
                            (selectedRoom.ceilingMaterialId || 'ceiling_flat_white')
                        )?.defaultDropCm ??
                        12
                      }
                      onChange={(e) =>
                        updateRoomCeilingDrop(selectedRoom.id, Number(e.target.value))
                      }
                      className="w-full px-2.5 py-1.5 bg-white border border-cyan-300 rounded-lg font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-cyan-900 mb-1">
                      嵌燈／主燈數量 (盞)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={40}
                      value={selectedRoom.recessedLightsCount ?? 4}
                      onChange={(e) =>
                        updateRoomLightsCount(selectedRoom.id, Number(e.target.value))
                      }
                      className="w-full px-2.5 py-1.5 bg-white border border-cyan-300 rounded-lg font-mono font-bold"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Selected Wall Inspector */}
          {selectedWall && (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-slate-100 p-3 rounded-xl">
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    已選取牆面 ({selectedWall.id})
                  </div>
                  <div className="text-[11px] text-slate-500">
                    牆厚 {selectedWall.thicknessCm} cm / 包含{' '}
                    {selectedWall.openings.length} 個門窗開口
                  </div>
                </div>
                <button
                  onClick={deleteSelected}
                  className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
                  title="刪除此牆段"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div>
                <div className="text-xs font-bold text-slate-700 mb-2">
                  更換此道牆面塗料 / 跳色漆：
                </div>
                <div className="space-y-2">
                  {MATERIAL_CATALOG.filter((m) => m.targetType === 'wall').map(
                    (mat) => {
                      const active = selectedWall.materialId === mat.id;
                      return (
                        <button
                          key={mat.id}
                          onClick={() =>
                            updateWallMaterial(selectedWall.id, mat.id)
                          }
                          className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition ${active
                              ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600'
                              : 'border-slate-200 hover:bg-slate-50'
                            }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-6 h-6 rounded-full border border-slate-300 shrink-0"
                              style={{ backgroundColor: mat.colorHex }}
                            />
                            <div>
                              <div className="text-xs font-bold text-slate-800">
                                {mat.name}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                NT$ {mat.unitPriceTiers[pricingTier].toLocaleString()}{' '}
                                / 坪
                              </div>
                            </div>
                          </div>
                          {active && (
                            <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                          )}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Selected Door / Window Opening Inspector */}
          {selectedOpeningObj && (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-sky-50 border border-sky-200 p-3 rounded-xl">
                <div>
                  <div className="text-xs font-bold text-sky-900">
                    已選取{selectedOpeningObj.opening.type === 'door' ? '房門開口' : '窗戶開口'}
                  </div>
                  <div className="text-[11px] text-sky-700">
                    自動從牆面油漆面積中扣除開口面積
                  </div>
                </div>
                <button
                  onClick={deleteSelected}
                  className="p-2 text-red-600 hover:bg-red-100 rounded-lg"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-600 mb-1">寬度 (cm)</label>
                  <input
                    type="number"
                    value={selectedOpeningObj.opening.widthCm}
                    onChange={(e) =>
                      updateOpening(
                        selectedOpeningObj.wall.id,
                        selectedOpeningObj.opening.id,
                        { widthCm: Number(e.target.value) }
                      )
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">高度 (cm)</label>
                  <input
                    type="number"
                    value={selectedOpeningObj.opening.heightCm}
                    onChange={(e) =>
                      updateOpening(
                        selectedOpeningObj.wall.id,
                        selectedOpeningObj.opening.id,
                        { heightCm: Number(e.target.value) }
                      )
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">
                    離牆起點距離 (cm)
                  </label>
                  <input
                    type="number"
                    value={selectedOpeningObj.opening.offsetFromStartCm}
                    onChange={(e) =>
                      updateOpening(
                        selectedOpeningObj.wall.id,
                        selectedOpeningObj.opening.id,
                        { offsetFromStartCm: Number(e.target.value) }
                      )
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">
                    離地高度/窗台高 (cm)
                  </label>
                  <input
                    type="number"
                    value={selectedOpeningObj.opening.elevationCm}
                    onChange={(e) =>
                      updateOpening(
                        selectedOpeningObj.wall.id,
                        selectedOpeningObj.opening.id,
                        { elevationCm: Number(e.target.value) }
                      )
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Selected Furniture Inspector */}
          {selectedFurniture && (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-purple-50 border border-purple-200 p-3 rounded-xl">
                <div>
                  <div className="text-[11px] font-bold text-purple-700">
                    已選取家具 / 系統櫃
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    {selectedFurniture.name}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => rotateFurniture(selectedFurniture.instanceId, 45)}
                    className="p-2 bg-white border border-purple-200 text-purple-700 hover:bg-purple-100 rounded-lg"
                    title="旋轉 45 度"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>
                  <button
                    onClick={deleteSelected}
                    className="p-2 bg-white border border-red-200 text-red-600 hover:bg-red-50 rounded-lg"
                    title="移除此家具"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Parametric Dimensions */}
              <div>
                <div className="text-xs font-bold text-slate-700 mb-2">
                  參數化尺寸調整（系統櫃/家具會依寬度自動連動報價）：
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <label className="block text-slate-500 mb-1">寬度 W (cm)</label>
                    <input
                      type="number"
                      value={selectedFurniture.dimensionsCm.width}
                      onChange={(e) =>
                        updateFurnitureDimensions(selectedFurniture.instanceId, {
                          width: Math.max(30, Number(e.target.value)),
                        })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">深度 D (cm)</label>
                    <input
                      type="number"
                      value={selectedFurniture.dimensionsCm.depth}
                      onChange={(e) =>
                        updateFurnitureDimensions(selectedFurniture.instanceId, {
                          depth: Math.max(25, Number(e.target.value)),
                        })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">高度 H (cm)</label>
                    <input
                      type="number"
                      value={selectedFurniture.dimensionsCm.height}
                      onChange={(e) =>
                        updateFurnitureDimensions(selectedFurniture.instanceId, {
                          height: Math.max(30, Number(e.target.value)),
                        })
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Color Swatches */}
              <div>
                <div className="text-xs font-bold text-slate-700 mb-2">
                  外觀色系與木紋配色：
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {[
                    '#EFECE6',
                    '#D5CFC7',
                    '#C8A57E',
                    '#A77E58',
                    '#7F5539',
                    '#8E979E',
                    '#475569',
                    '#588157',
                  ].map((hex) => (
                    <button
                      key={hex}
                      onClick={() =>
                        updateFurnitureColor(selectedFurniture.instanceId, hex)
                      }
                      className={`w-7 h-7 rounded-full border-2 transition ${selectedFurniture.colorHex === hex
                          ? 'border-blue-600 scale-110'
                          : 'border-slate-300'
                        }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              {/* Custom Price Override */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  自訂實際詢價金額 (NT$) — 留空則依檔位自動試算：
                </label>
                <input
                  type="number"
                  placeholder="依目前檔位自動試算"
                  value={selectedFurniture.customPrice ?? ''}
                  onChange={(e) =>
                    updateFurnitureCustomPrice(
                      selectedFurniture.instanceId,
                      e.target.value === '' ? null : Number(e.target.value)
                    )
                  }
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom Export Actions Footer */}
      <div className="p-3 border-t border-slate-200 bg-slate-50 flex items-center gap-2">
        <button
          onClick={handleExportCSV}
          className="flex-1 py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 shadow-sm transition"
        >
          <Download className="w-3.5 h-3.5" />
          <span>匯出 Excel (CSV) 估價單</span>
        </button>
        <button
          onClick={() => window.print()}
          className="py-2 px-3 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition"
          title="列印或另存 PDF 預算表"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>列印 / PDF</span>
        </button>
      </div>
    </aside>
  );
}

