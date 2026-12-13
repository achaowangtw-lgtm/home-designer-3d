'use client';

import React, { useRef, useState } from 'react';
import { useDesignerStore } from '@/store/useDesignerStore';
import {
  MATERIAL_CATALOG,
  PRICING_TIER_LABELS,
  getDesignStylePreset,
} from '@/data/catalog';
import { calculateProjectBudget } from '@/utils/calculator';
import { DesignVersionSnapshot } from '@/types/designer';
import {
  BookmarkPlus,
  Save,
  GitCompare,
  FolderOpen,
  Trash2,
  Download,
  Upload,
  Check,
  X,
  ArrowRight,
  Sparkles,
} from 'lucide-react';

export default function VersionCompareModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const {
    savedVersions,
    activeVersionId,
    saveVersionSnapshot,
    updateActiveVersionSnapshot,
    loadVersionSnapshot,
    deleteVersionSnapshot,
    importVersionsFromJson,
  } = useDesignerStore();

  const [newVersionName, setNewVersionName] = useState('');
  const [selectedCompareIds, setSelectedCompareIds] = useState<string[]>([]);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const activeVersion = savedVersions.find((v) => v.id === activeVersionId) || null;

  const handleOverwriteCurrent = () => {
    const snap = updateActiveVersionSnapshot(newVersionName.trim() || undefined);
    if (!snap) return;
    setNewVersionName('');
    setSaveFeedback(`已覆蓋更新「${snap.versionName}」！`);
    setTimeout(() => setSaveFeedback(null), 2500);
  };

  const handleSaveCurrent = (e: React.FormEvent) => {
    e.preventDefault();
    const defaultName =
      newVersionName.trim() ||
      `方案 V${savedVersions.length + 1} (${
        PRICING_TIER_LABELS[useDesignerStore.getState().pricingTier].label
      })`;
    const snap = saveVersionSnapshot(defaultName);
    setNewVersionName('');
    setSaveFeedback(`已儲存「${snap.versionName}」！`);

    // Auto-select for comparison if less than 3 selected
    setSelectedCompareIds((prev) =>
      prev.length < 3 ? [snap.id, ...prev] : prev
    );
    setTimeout(() => setSaveFeedback(null), 2500);
  };

  const toggleCompareSelection = (id: string) => {
    setSelectedCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 3) return [...prev.slice(1), id]; // keep max 3
      return [...prev, id];
    });
  };

  const handleExportProjectJSON = () => {
    const dataStr = JSON.stringify(savedVersions, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `HomeDesigner_設計版本備份_${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportProjectJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result));
        if (Array.isArray(parsed)) {
          importVersionsFromJson(parsed as DesignVersionSnapshot[]);
          setSaveFeedback(`成功匯入 ${parsed.length} 個設計版本！`);
          setTimeout(() => setSaveFeedback(null), 3000);
        }
      } catch {
        alert('JSON 檔案格式不正確');
      }
    };
    reader.readAsText(file);
  };

  const comparedVersions = savedVersions.filter((v) =>
    selectedCompareIds.includes(v.id)
  );
  const baselineVersion = comparedVersions[0] || null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 select-none">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <GitCompare className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="text-base font-bold">
                設計版本存檔與多方案 A/B 並排比對中心
              </h2>
              <p className="text-xs text-slate-400">
                儲存不同格局、材質檔位或家具擺設方案，一鍵比對預算差額與空間配置差異
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              onChange={handleImportProjectJSON}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 border border-slate-700"
              title="從電腦載入先前備份的 .json 設計專案檔"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>匯入專案檔 (.json)</span>
            </button>

            {savedVersions.length > 0 && (
              <button
                onClick={handleExportProjectJSON}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 border border-slate-700"
                title="將所有設計版本下載存成 .json 檔案保存"
              >
                <Download className="w-3.5 h-3.5" />
                <span>下載備份 (.json)</span>
              </button>
            )}

            <button
              onClick={onClose}
              className="ml-2 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Save Current Version Bar */}
        <form
          onSubmit={handleSaveCurrent}
          className="px-6 py-3.5 bg-blue-50/70 border-b border-blue-100 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 flex-1 min-w-[280px]">
            <BookmarkPlus className="w-4 h-4 text-blue-600 shrink-0" />
            <span className="text-xs font-bold text-slate-800 shrink-0">
              將目前畫布設計另存為新版本：
            </span>
            <input
              type="text"
              value={newVersionName}
              onChange={(e) => setNewVersionName(e.target.value)}
              placeholder="輸入版本名稱，例如：方案 A - 北歐木地板平價版 / 方案 B - 頂天系統櫃高階版"
              className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex items-center gap-3">
            {saveFeedback && (
              <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-lg">
                {saveFeedback}
              </span>
            )}
            {activeVersion && (
              <button
                type="button"
                onClick={handleOverwriteCurrent}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-sm flex items-center gap-1.5 transition"
                title={`直接覆蓋儲存回原方案「${activeVersion.versionName}」`}
              >
                <Save className="w-3.5 h-3.5" />
                <span>覆蓋原方案</span>
              </button>
            )}
            <button
              type="submit"
              className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg shadow-sm flex items-center gap-1.5 transition"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>{activeVersion ? '另存新版本' : '立即存檔快照'}</span>
            </button>
          </div>
        </form>

        {/* Body Content: Left Saved List + Right Side-by-Side Comparison */}
        <div className="flex-1 flex min-h-0 overflow-hidden divide-x divide-slate-200">
          {/* Left Column: Saved Versions List */}
          <div className="w-80 bg-slate-50 flex flex-col h-full shrink-0">
            <div className="p-3.5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">
                已儲存版本清單 ({savedVersions.length})
              </span>
              <span className="text-[11px] text-slate-500">
                勾選 2~3 個進行比對
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {savedVersions.length === 0 ? (
                <div className="text-center py-10 px-4 text-xs text-slate-500 space-y-2">
                  <Sparkles className="w-7 h-7 text-slate-400 mx-auto" />
                  <div className="font-bold text-slate-700">
                    尚未儲存任何設計版本
                  </div>
                  <p>
                    請點擊上方「立即存檔快照」保存第一版，接著修改材質或家具後再存第二版，即可並排比對預算差異！
                  </p>
                </div>
              ) : (
                savedVersions.map((ver) => {
                  const isCurrent = activeVersionId === ver.id;
                  const isCompared = selectedCompareIds.includes(ver.id);

                  return (
                    <div
                      key={ver.id}
                      className={`p-3 rounded-xl border transition bg-white ${
                        isCompared
                          ? 'border-blue-600 ring-1 ring-blue-600'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <label className="flex items-start gap-2 cursor-pointer flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={isCompared}
                            onChange={() => toggleCompareSelection(ver.id)}
                            className="mt-0.5 rounded text-blue-600"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
                              <span>{ver.versionName}</span>
                              {isCurrent && (
                                <span className="px-1.5 py-0.5 text-[10px] bg-emerald-100 text-emerald-800 rounded font-semibold">
                                  目前畫布
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5">
                              <span>{ver.savedAt}</span>
                              {getDesignStylePreset(ver.designStyle) && (
                                <span
                                  className={`px-1.5 py-0.2 rounded text-[10px] font-bold border ${
                                    getDesignStylePreset(ver.designStyle)!.badgeClass
                                  }`}
                                >
                                  {getDesignStylePreset(ver.designStyle)!.name}
                                </span>
                              )}
                            </div>
                          </div>
                        </label>

                        <button
                          onClick={() => deleteVersionSnapshot(ver.id)}
                          className="p-1 text-slate-400 hover:text-red-600 rounded"
                          title="刪除此版本"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                        <div>
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold mr-1.5 ${
                              PRICING_TIER_LABELS[ver.pricingTier].badgeColor
                            }`}
                          >
                            {PRICING_TIER_LABELS[ver.pricingTier].label}
                          </span>
                          <span className="font-mono font-bold text-slate-900">
                            NT$ {ver.summary.grandTotal.toLocaleString()}
                          </span>
                        </div>

                        <button
                          onClick={() => {
                            loadVersionSnapshot(ver.id);
                            onClose();
                          }}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 rounded-lg text-[11px] font-bold flex items-center gap-1 transition"
                        >
                          <FolderOpen className="w-3 h-3" />
                          <span>載入編輯</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Side-by-Side Comparison Matrix */}
          <div className="flex-1 bg-white overflow-y-auto p-6">
            {comparedVersions.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 py-16">
                <GitCompare className="w-10 h-10 text-slate-300 mb-3" />
                <div className="text-sm font-bold text-slate-700">
                  請從左側勾選 2 ～ 3 個設計版本進行並排比較
                </div>
                <p className="text-xs text-slate-500 mt-1 max-w-md">
                  系統會以第一個勾選的版本作為「基準方案」，自動計算其他方案的總價增減、硬裝材質差異與軟裝家具清單變化。
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <span>多方案規格與預算並排比對表</span>
                    <span className="text-xs font-normal text-slate-500">
                      （以「{baselineVersion?.versionName}」為基準比較差額）
                    </span>
                  </h3>
                </div>

                {/* Comparison Columns Grid */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {comparedVersions.map((ver, idx) => {
                    const diffTotal =
                      ver.summary.grandTotal -
                      (baselineVersion?.summary.grandTotal || 0);
                    const diffHard =
                      ver.summary.hardDecorationTotal -
                      (baselineVersion?.summary.hardDecorationTotal || 0);
                    const diffSoft =
                      ver.summary.softFurnitureTotal -
                      (baselineVersion?.summary.softFurnitureTotal || 0);

                    const detailedBudget = calculateProjectBudget({
                      corners: ver.corners,
                      walls: ver.walls,
                      rooms: ver.rooms,
                      furnitures: ver.furnitures,
                      ceilingHeightCm: ver.ceilingHeightCm,
                      pricingTier: ver.pricingTier,
                      includeProtectionAndCleanup:
                        ver.includeProtectionAndCleanup,
                      includeBasicElectrical: ver.includeBasicElectrical,
                      customUnitPrices: ver.customUnitPrices,
                    });

                    return (
                      <div
                        key={ver.id}
                        className={`rounded-2xl border p-4 flex flex-col justify-between space-y-4 ${
                          idx === 0
                            ? 'border-blue-600 bg-blue-50/20'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="space-y-3">
                          {/* Version Header */}
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span
                                className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold mb-1 ${
                                  idx === 0
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {idx === 0 ? '基準方案' : `對照方案 #${idx + 1}`}
                              </span>
                              <h4 className="text-sm font-extrabold text-slate-900">
                                {ver.versionName}
                              </h4>
                              <div className="text-[11px] text-slate-400">
                                儲存時間：{ver.savedAt}
                              </div>
                            </div>
                          </div>

                          {/* Total Price & Diff Badge */}
                          <div className="p-3 rounded-xl bg-slate-900 text-white">
                            <div className="text-[11px] text-slate-400">
                              預估總預算 ({PRICING_TIER_LABELS[ver.pricingTier].label})
                            </div>
                            <div className="text-xl font-black font-mono text-amber-300 mt-0.5">
                              NT$ {ver.summary.grandTotal.toLocaleString()}
                            </div>
                            {idx > 0 && (
                              <div
                                className={`text-xs font-mono font-bold mt-1 ${
                                  diffTotal > 0
                                    ? 'text-rose-400'
                                    : diffTotal < 0
                                    ? 'text-emerald-400'
                                    : 'text-slate-300'
                                }`}
                              >
                                {diffTotal > 0
                                  ? `▲ 比基準貴 +NT$ ${diffTotal.toLocaleString()}`
                                  : diffTotal < 0
                                  ? `▼ 比基準省 -NT$ ${Math.abs(
                                      diffTotal
                                    ).toLocaleString()}`
                                  : '與基準方案同價'}
                              </div>
                            )}
                          </div>

                          {/* Key Metrics Rows */}
                          <div className="space-y-2 text-xs border-t border-b border-slate-200 py-3">
                            <div className="flex justify-between">
                              <span className="text-slate-500">室內總坪數 / 樓高</span>
                              <span className="font-mono font-bold text-slate-800">
                                {ver.summary.totalFloorPing} 坪 / {ver.ceilingHeightCm}cm
                              </span>
                            </div>

                            <div className="flex justify-between">
                              <span className="text-slate-500">牆面塗刷淨面積</span>
                              <span className="font-mono font-bold text-slate-800">
                                {ver.summary.totalWallPaintPing} 坪
                              </span>
                            </div>

                            <div className="flex justify-between">
                              <span className="text-slate-500">硬裝工程小計</span>
                              <div className="text-right font-mono">
                                <span className="font-bold text-slate-800">
                                  ${ver.summary.hardDecorationTotal.toLocaleString()}
                                </span>
                                {idx > 0 && diffHard !== 0 && (
                                  <span
                                    className={`ml-1 text-[11px] ${
                                      diffHard > 0 ? 'text-rose-600' : 'text-emerald-600'
                                    }`}
                                  >
                                    ({diffHard > 0 ? '+' : ''}
                                    {diffHard.toLocaleString()})
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex justify-between">
                              <span className="text-slate-500">軟裝家具與系統櫃</span>
                              <div className="text-right font-mono">
                                <span className="font-bold text-slate-800">
                                  ${ver.summary.softFurnitureTotal.toLocaleString()}
                                </span>
                                {idx > 0 && diffSoft !== 0 && (
                                  <span
                                    className={`ml-1 text-[11px] ${
                                      diffSoft > 0 ? 'text-rose-600' : 'text-emerald-600'
                                    }`}
                                  >
                                    ({diffSoft > 0 ? '+' : ''}
                                    {diffSoft.toLocaleString()})
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Rooms & Materials Summary */}
                          <div>
                            <div className="text-[11px] font-bold text-slate-500 uppercase mb-1.5">
                              各房間地坪材質配置 ({ver.rooms.length} 區)
                            </div>
                            <div className="space-y-1">
                              {ver.rooms.map((r) => {
                                const mat = MATERIAL_CATALOG.find(
                                  (m) => m.id === r.floorMaterialId
                                );
                                return (
                                  <div
                                    key={r.id}
                                    className="flex items-center justify-between text-xs bg-slate-50 px-2 py-1 rounded border border-slate-100"
                                  >
                                    <span className="font-medium text-slate-700">
                                      {r.name}
                                    </span>
                                    <span className="text-[11px] text-slate-600 truncate max-w-[140px]">
                                      {mat?.name.split('（')[0]}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {/* Furnitures List */}
                          <div>
                            <div className="text-[11px] font-bold text-slate-500 uppercase mb-1.5">
                              選配家具與系統櫃 ({ver.furnitures.length} 件)
                            </div>
                            <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
                              {detailedBudget.items
                                .filter((i) => i.category === 'furniture')
                                .map((fItem) => (
                                  <div
                                    key={fItem.id}
                                    className="flex items-center justify-between text-[11px] bg-purple-50/50 px-2 py-1 rounded border border-purple-100"
                                  >
                                    <span className="text-slate-700 truncate pr-2">
                                      {fItem.name}
                                    </span>
                                    <span className="font-mono font-semibold text-slate-800 shrink-0">
                                      ${fItem.subtotal.toLocaleString()}
                                    </span>
                                  </div>
                                ))}
                            </div>
                          </div>
                        </div>

                        {/* Load This Version Button */}
                        <button
                          onClick={() => {
                            loadVersionSnapshot(ver.id);
                            onClose();
                          }}
                          className="w-full py-2 px-3 bg-slate-900 hover:bg-blue-600 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>切換至此版本繼續編輯</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

