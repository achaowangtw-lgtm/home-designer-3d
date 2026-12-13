'use client';

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useDesignerStore } from '@/store/useDesignerStore';
import {
  DESIGN_STYLE_PRESETS,
  FURNITURE_CATALOG,
  PRICING_TIER_LABELS,
  getDesignStylePreset,
} from '@/data/catalog';
import Floorplan2DEditor from '@/components/Floorplan2DEditor';
import BudgetAndInspectorPanel from '@/components/BudgetAndInspectorPanel';
import VersionCompareModal from '@/components/VersionCompareModal';
import AuthModal from '@/components/AuthModal';
import CustomGlbUploadModal from '@/components/CustomGlbUploadModal';
import DesignerMatchModal from '@/components/DesignerMatchModal';
import {
  MousePointer,
  PenTool,
  DoorOpen,
  AppWindow,
  Ruler,
  Upload,
  Sparkles,
  Sofa,
  Columns,
  Square,
  Box,
  LayoutTemplate,
  Plus,
  BookmarkPlus,
  Save,
  GitCompare,
  FolderOpen,
  FilePlus2,
  ArrowRight,
  KeyRound,
  Cpu,
  Undo2,
  Redo2,
  Palette,
  UserCircle2,
  Briefcase,
  Grid2x2Plus,
} from 'lucide-react';
import { DesignStyleId, DesignVersionSnapshot } from '@/types/designer';
import { API_BASE_URL, apiUrl } from '@/lib/api';

const Room3DViewer = dynamic(() => import('@/components/Room3DViewer'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full bg-slate-900 flex items-center justify-center text-slate-400 text-sm">
      載入 3D WebGL 渲染引擎中...
    </div>
  ),
});

const SHOW_DESIGNER_MATCH = false;

export default function HomeDesignerPage() {
  const {
    projectTitle,
    designStyle,
    viewMode,
    activeTool,
    floorplanImageUrl,
    floorplanOpacity,
    scalePxPerCm,
    pricingTier,
    corners,
    walls,
    furnitures,
    savedVersions,
    activeVersionId,
    authUser,
    customGlbModels,
    historyPast,
    historyFuture,
    setProjectTitle,
    setViewMode,
    setActiveTool,
    setFloorplanImage,
    setFloorplanOpacity,
    addFurnitureFromCatalog,
    placeCustomGlbFurniture,
    applyPresetLayout,
    applyDesignStyle,
    loadSavedVersionsFromStorage,
    initAuthAndCloudSync,
    saveVersionSnapshot,
    updateActiveVersionSnapshot,
    loadVersionSnapshot,
    importVersionsFromJson,
    resetToBlankProject,
    undo,
    redo,
  } = useDesignerStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonImportInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadedFloorplanFile, setUploadedFloorplanFile] = useState<File | null>(null);
  const [geminiApiKey, setGeminiApiKey] = useState<string>('');
  const [preferredEngine, setPreferredEngine] = useState<'auto' | 'opencv'>('auto');
  const [showAiSettings, setShowAiSettings] = useState(false);
  const [isAnalyzingAI, setIsAnalyzingAI] = useState(false);
  const [aiStatusMessage, setAiStatusMessage] = useState<string | null>(null);
  const [aiStatusTone, setAiStatusTone] = useState<'info' | 'success' | 'warn'>('info');
  const [isVersionModalOpen, setIsVersionModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isGlbModalOpen, setIsGlbModalOpen] = useState(false);
  const [isDesignerModalOpen, setIsDesignerModalOpen] = useState(false);
  const [quickSaveToast, setQuickSaveToast] = useState<string | null>(null);
  const [dismissBlankGuide, setDismissBlankGuide] = useState(false);

  const isBlankWorkspace =
    corners.length === 0 &&
    walls.length === 0 &&
    furnitures.length === 0 &&
    !floorplanImageUrl;

  useEffect(() => {
    loadSavedVersionsFromStorage();
    initAuthAndCloudSync();
    if (typeof window !== 'undefined') {
      const savedKey = window.localStorage.getItem('homedesigner_gemini_api_key');
      if (savedKey) setGeminiApiKey(savedKey);
    }
  }, [loadSavedVersionsFromStorage, initAuthAndCloudSync]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          redo();
        } else {
          undo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undo, redo]);

  const handleGeminiKeyChange = (val: string) => {
    setGeminiApiKey(val);
    if (typeof window !== 'undefined') {
      if (val.trim()) {
        window.localStorage.setItem('homedesigner_gemini_api_key', val.trim());
      } else {
        window.localStorage.removeItem('homedesigner_gemini_api_key');
      }
    }
  };

  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result));
        if (Array.isArray(parsed) && parsed.length > 0) {
          importVersionsFromJson(parsed as DesignVersionSnapshot[]);
          setQuickSaveToast(`已匯入 ${parsed.length} 個存檔方案，請點選載入`);
          setTimeout(() => setQuickSaveToast(null), 3000);
        }
      } catch {
        alert('JSON 檔案格式不正確');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleResetBlank = () => {
    resetToBlankProject();
    setUploadedFloorplanFile(null);
    setAiStatusMessage(null);
    setDismissBlankGuide(false);
  };

  const activeVersion = savedVersions.find((v) => v.id === activeVersionId) || null;

  const handleOverwriteActiveVersion = () => {
    const snap = updateActiveVersionSnapshot();
    if (!snap) return;
    setQuickSaveToast(`已更新原方案：${snap.versionName}`);
    setTimeout(() => setQuickSaveToast(null), 2500);
  };

  const handleQuickSaveVersion = () => {
    const styleObj = getDesignStylePreset(designStyle);
    const styleTag = styleObj ? `-${styleObj.name}` : '';
    const label = `方案 V${savedVersions.length + 1}${styleTag} (${PRICING_TIER_LABELS[pricingTier].label})`;
    const snap = saveVersionSnapshot(label);
    setQuickSaveToast(`已存檔：${snap.versionName}`);
    setTimeout(() => setQuickSaveToast(null), 2500);
  };

  const handleApplyDesignStyle = (styleId: DesignStyleId) => {
    applyDesignStyle(styleId);
    const styleObj = getDesignStylePreset(styleId);
    setQuickSaveToast(
      styleObj
        ? `已套用「${styleObj.name}」裝潢與家具渲染`
        : '已切回自訂預設材質'
    );
    setTimeout(() => setQuickSaveToast(null), 2500);
  };

  const handleFloorplanUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const objectUrl = URL.createObjectURL(file);
    setUploadedFloorplanFile(file);
    setFloorplanImage(objectUrl);
    setDismissBlankGuide(true);
    setAiStatusTone('info');
    setAiStatusMessage(
      `已載入「${file.name}」！請點擊「AI 辨識牆線」自動描繪牆壁，或使用「比例尺校正」設定真實尺寸。`
    );
    e.target.value = '';
  };

  const handleRunAIFloorplanRecognition = async () => {
    if (!uploadedFloorplanFile) {
      setAiStatusTone('warn');
      setAiStatusMessage('請先點擊「上傳 2D 底圖」選擇一張平面圖圖片（JPG/PNG），再執行 AI 辨識！');
      fileInputRef.current?.click();
      return;
    }

    setIsAnalyzingAI(true);
    setAiStatusTone('info');
    const usingGemini = preferredEngine !== 'opencv' && geminiApiKey.trim().length > 0;
    setAiStatusMessage(
      usingGemini
        ? '正在透過 Gemini Vision API 自動選擇最新可用模型解析平面圖牆線、門窗與房間名稱...'
        : '正在透過本機 OpenCV 演算法偵測平面圖牆線與空間輪廓...'
    );

    try {
      const formData = new FormData();
      formData.append('file', uploadedFloorplanFile);
      formData.append('scale_px_per_cm', String(scalePxPerCm));
      formData.append('preferred_engine', preferredEngine);
      if (geminiApiKey.trim()) {
        formData.append('gemini_api_key', geminiApiKey.trim());
      }

      const res = await fetch(apiUrl('/api/v1/floorplan/analyze'), {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const errPayload = await res.json().catch(() => ({}));
        throw new Error(errPayload.detail || `後端回傳錯誤 (${res.status})`);
      }

      const data = await res.json();
      applyPresetLayout('ai_detected', data.scene_data);

      const stats = data.stats || {};
      const summaryText = `辨識完成（引擎：${data.engine}）！共偵測 ${stats.walls ?? 0} 道牆、${stats.openings ?? 0} 個門窗、${stats.rooms ?? 0} 個房間。可拖曳 2D 白點微調。`;
      if (data.fallback_reason) {
        setAiStatusTone('warn');
        setAiStatusMessage(`${data.fallback_reason}。${summaryText}`);
      } else {
        setAiStatusTone('success');
        setAiStatusMessage(summaryText);
      }
    } catch (err) {
      setAiStatusTone('warn');
      const msg = err instanceof Error ? err.message : '未知錯誤';
      setAiStatusMessage(
        `無法連線至後端辨識服務 (${API_BASE_URL})：${msg}。請確認 Python FastAPI 後端已啟動。`
      );
    } finally {
      setIsAnalyzingAI(false);
    }
  };

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-slate-100">
      {/* Top Navigation & Tool Header */}
      <header className="h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between shrink-0 z-20">
        {/* Brand & Project Title */}
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white font-black text-sm shadow-sm">
            3D
          </div>
          <div>
            <input
              type="text"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              className="text-sm font-bold text-slate-900 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-blue-600 focus:outline-none px-1"
            />
            <div className="text-[11px] text-slate-500 px-1">
              平面圖建模 • 軟硬裝配置 • 即時坪數與預算試算
            </div>
          </div>
        </div>

        {/* Center 2D Drawing & Calibration Tools */}
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
          <button
            onClick={() => setActiveTool('select')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              activeTool === 'select'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MousePointer className="w-3.5 h-3.5" />
            <span>選取 / 拖拉</span>
          </button>

          <button
            onClick={() => setActiveTool('draw_wall')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              activeTool === 'draw_wall'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span>畫牆壁</span>
          </button>

          <button
            onClick={() => setActiveTool('draw_room')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              activeTool === 'draw_room'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
            title="手動框選或點選多邊形劃分新的房間區域（設定獨立地板、天花板與坪數）"
          >
            <Grid2x2Plus className="w-3.5 h-3.5" />
            <span>劃分房間</span>
          </button>

          <button
            onClick={() => setActiveTool('add_door')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              activeTool === 'add_door'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <DoorOpen className="w-3.5 h-3.5" />
            <span>加房門</span>
          </button>

          <button
            onClick={() => setActiveTool('add_window')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              activeTool === 'add_window'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <AppWindow className="w-3.5 h-3.5" />
            <span>加窗戶</span>
          </button>

          <button
            onClick={() => setActiveTool('calibrate_scale')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              activeTool === 'calibrate_scale'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
            title="在底圖上拉一條已知長度的線，自動校正全圖比例尺"
          >
            <Ruler className="w-3.5 h-3.5" />
            <span>比例尺校正</span>
          </button>

          <div className="w-px h-5 bg-slate-300 mx-0.5" />

          <button
            onClick={() => undo()}
            disabled={historyPast.length === 0}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-700 hover:bg-white hover:text-blue-700 hover:shadow-sm disabled:opacity-35 disabled:pointer-events-none transition"
            title={`恢復上一步 (Ctrl+Z) — 目前可復原 ${historyPast.length} 步`}
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>上一步</span>
          </button>

          <button
            onClick={() => redo()}
            disabled={historyFuture.length === 0}
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-bold text-slate-700 hover:bg-white hover:text-blue-700 hover:shadow-sm disabled:opacity-35 disabled:pointer-events-none transition"
            title={`重做下一步 (Ctrl+Y / Ctrl+Shift+Z) — 可重做 ${historyFuture.length} 步`}
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right Viewport Mode Switcher & Version Save/Compare Controls */}
        <div className="flex items-center gap-2">
          {quickSaveToast && (
            <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-xs font-bold animate-pulse">
              {quickSaveToast}
            </span>
          )}

          <button
            onClick={handleResetBlank}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold transition"
            title="清空目前畫布，開啟全新空白方案"
          >
            <FilePlus2 className="w-3.5 h-3.5 text-slate-600" />
            <span>空白方案</span>
          </button>

          {activeVersion && (
            <button
              onClick={handleOverwriteActiveVersion}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
              title={`將目前編輯直接覆蓋儲存回「${activeVersion.versionName}」`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>儲存原方案</span>
            </button>
          )}

          <button
            onClick={handleQuickSaveVersion}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold transition"
            title="將目前格局、材質與家具配置另存成一個新版本"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            <span>{activeVersion ? '另存新版本' : '快速存檔'}</span>
          </button>

          <button
            onClick={() => setIsVersionModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm transition"
            title="開啟多版本管理與 A/B 方案並排預算比對"
          >
            <GitCompare className="w-3.5 h-3.5 text-amber-400" />
            <span>版本比對 ({savedVersions.length})</span>
          </button>

          {SHOW_DESIGNER_MATCH && (
            <button
              onClick={() => setIsDesignerModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
              title="依據目前風格與坪數媒合室內設計師或統包工班詢價"
            >
              <Briefcase className="w-3.5 h-3.5" />
              <span>設計師媒合</span>
            </button>
          )}

          <button
            onClick={() => setIsAuthModalOpen(true)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition ${
              authUser
                ? 'bg-sky-50 hover:bg-sky-100 text-sky-800 border-sky-200'
                : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
            }`}
            title={authUser ? `已登入：${authUser.email}（雲端同步中）` : '登入或註冊以開啟雲端資料庫同步'}
          >
            <UserCircle2 className="w-3.5 h-3.5" />
            <span>{authUser ? authUser.name : '登入'}</span>
          </button>

          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold">
            <button
              onClick={() => setViewMode('2d')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition ${
                viewMode === '2d'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              <Square className="w-3.5 h-3.5" />
              <span>純 2D</span>
            </button>
            <button
              onClick={() => setViewMode('split')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition ${
                viewMode === 'split'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              <Columns className="w-3.5 h-3.5" />
              <span>2D + 3D 雙視角</span>
            </button>
            <button
              onClick={() => setViewMode('3d')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition ${
                viewMode === '3d'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              <span>純 3D</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area: Left Catalog + Center 2D/3D Editors + Right Budget Panel */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Sidebar: Floorplan Upload, AI Trace, Presets & Furniture Catalog */}
        <aside className="w-72 bg-white border-r border-slate-200 flex flex-col h-full shrink-0 select-none">
          <div className="p-3.5 border-b border-slate-200 space-y-2.5 bg-slate-50/60">
            <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5 text-blue-600" />
              <span>步驟 1：匯入平面圖與 AI 建模</span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFloorplanUpload}
              className="hidden"
            />

            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => fileInputRef.current?.click()}
                className="py-2 px-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>上傳 2D 底圖</span>
              </button>

              <button
                onClick={handleRunAIFloorplanRecognition}
                disabled={isAnalyzingAI}
                className="py-2 px-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1 shadow-sm disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isAnalyzingAI ? '辨識中...' : 'AI 辨識牆線'}</span>
              </button>
            </div>

            {/* Dual-Engine AI Settings Toggle (Gemini Vision + Local OpenCV Fallback) */}
            <div className="pt-0.5">
              <button
                type="button"
                onClick={() => setShowAiSettings((s) => !s)}
                className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-[11px] font-semibold text-slate-700"
              >
                <span className="flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-indigo-600" />
                  <span>
                    辨識引擎：
                    {preferredEngine === 'opencv'
                      ? '本機 OpenCV'
                      : geminiApiKey.trim()
                      ? 'Gemini Vision (優先)'
                      : '自動 (本機 OpenCV)'}
                  </span>
                </span>
                <span className="text-[10px] text-blue-600">
                  {showAiSettings ? '收起設定' : 'API Key 設定'}
                </span>
              </button>

              {showAiSettings && (
                <div className="mt-1.5 p-2.5 rounded-xl bg-white border border-slate-200 space-y-2 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreferredEngine('auto')}
                      className={`flex-1 py-1 rounded-md font-bold border ${
                        preferredEngine === 'auto'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      自動 (Gemini優先)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreferredEngine('opencv')}
                      className={`flex-1 py-1 rounded-md font-bold border ${
                        preferredEngine === 'opencv'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      純本機 OpenCV
                    </button>
                  </div>

                  <div>
                    <label className="flex items-center gap-1 text-slate-600 font-semibold mb-1">
                      <KeyRound className="w-3 h-3 text-amber-600" />
                      <span>Gemini API Key（選填，留空則自動用 OpenCV）</span>
                    </label>
                    <input
                      type="password"
                      value={geminiApiKey}
                      onChange={(e) => handleGeminiKeyChange(e.target.value)}
                      placeholder="貼上 AIza...（僅存於本機瀏覽器）"
                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono"
                    />
                  </div>
                </div>
              )}
            </div>

            {floorplanImageUrl && (
              <div className="pt-1">
                <div className="flex justify-between text-[11px] text-slate-600 mb-1">
                  <span>底圖透明度</span>
                  <span>{Math.round(floorplanOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={0.95}
                  step={0.05}
                  value={floorplanOpacity}
                  onChange={(e) => setFloorplanOpacity(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </div>
            )}

            {aiStatusMessage && (
              <div
                className={`p-2 rounded-lg border text-[11px] leading-snug ${
                  aiStatusTone === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : aiStatusTone === 'warn'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-blue-50 border-blue-200 text-blue-900'
                }`}
              >
                {aiStatusMessage}
              </div>
            )}

            {/* Quick Room Templates */}
            <div className="pt-1">
              <div className="text-[11px] font-semibold text-slate-500 mb-1.5 flex items-center gap-1">
                <LayoutTemplate className="w-3 h-3" />
                <span>或快速載入標準房型範本：</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => applyPresetLayout('two_bedroom')}
                  className="py-1.5 px-2 text-[11px] font-semibold bg-white border border-slate-200 hover:border-blue-400 rounded-lg text-slate-700"
                >
                  標準兩房一廳 (13坪)
                </button>
                <button
                  onClick={() => applyPresetLayout('studio')}
                  className="py-1.5 px-2 text-[11px] font-semibold bg-white border border-slate-200 hover:border-blue-400 rounded-lg text-slate-700"
                >
                  單身套房改造 (5坪)
                </button>
              </div>
            </div>
          </div>

          {/* Step 2: Interior Design Style Selector */}
          <div className="p-3.5 border-b border-slate-200 bg-white space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-amber-600" />
                <span>步驟 2：一鍵套用裝潢與家具風格</span>
              </div>
              {designStyle !== 'default' && (
                <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
                  {getDesignStylePreset(designStyle)?.name}
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {DESIGN_STYLE_PRESETS.map((style) => {
                const isActive = designStyle === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => handleApplyDesignStyle(style.id)}
                    title={style.subtitle}
                    className={`p-1.5 rounded-lg border text-left transition flex flex-col gap-1 ${
                      isActive
                        ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                        : 'border-slate-200 bg-slate-50/70 hover:bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-extrabold text-slate-800">
                        {style.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-0.5">
                      {style.swatches.map((hex, i) => (
                        <span
                          key={i}
                          className="w-3 h-2 rounded-sm border border-black/15"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Furniture Catalog List */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-1">
              <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Sofa className="w-3.5 h-3.5 text-purple-600" />
                <span>步驟 3：3D 家具與家電</span>
              </div>
              <button
                type="button"
                onClick={() => setIsGlbModalOpen(true)}
                className="px-2 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-[10px] font-bold flex items-center gap-1 transition"
                title="上傳外部 .glb 或 .gltf 高精度 3D 模型"
              >
                <Upload className="w-3 h-3" />
                <span>匯入 .glb</span>
              </button>
            </div>

            {customGlbModels.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold text-purple-700 uppercase">
                  已上傳的自訂 .glb 3D 模型 ({customGlbModels.length})
                </div>
                {customGlbModels.map((m) => (
                  <div
                    key={m.id}
                    onClick={() => placeCustomGlbFurniture(m)}
                    className="group p-2 rounded-xl border border-purple-200 hover:border-purple-500 bg-purple-50/30 cursor-pointer transition flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-purple-600 text-white shrink-0 flex items-center justify-center text-[10px] font-bold">
                        GLB
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-800 truncate">
                          {m.name}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {m.defaultDimensionsCm.width}×{m.defaultDimensionsCm.depth}×{m.defaultDimensionsCm.height}cm • NT$ {m.defaultPrice.toLocaleString()}
                        </div>
                      </div>
                    </div>
                    <span className="p-1 rounded-lg bg-purple-100 group-hover:bg-purple-600 group-hover:text-white text-purple-700 shrink-0">
                      <Plus className="w-3.5 h-3.5" />
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2">
              {FURNITURE_CATALOG.map((item) => {
                const activePreset = getDesignStylePreset(designStyle);
                const previewColor =
                  activePreset && item.shapeType !== 'custom_glb'
                    ? activePreset.furnitureColors[item.shapeType]
                    : item.defaultColorHex;
                return (
                  <div
                    key={item.id}
                    onClick={() => addFurnitureFromCatalog(item.id)}
                    className="group p-2.5 rounded-xl border border-slate-200 hover:border-blue-500 hover:bg-blue-50/30 bg-white cursor-pointer transition flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-8 h-8 rounded-lg border border-slate-300 shrink-0 flex items-center justify-center text-[10px] font-bold text-slate-700"
                        style={{ backgroundColor: previewColor }}
                      >
                        {item.categoryLabel.slice(0, 2)}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-800 truncate group-hover:text-blue-700">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {item.defaultDimensionsCm.width}×
                          {item.defaultDimensionsCm.depth}×
                          {item.defaultDimensionsCm.height}cm • NT${' '}
                          {item.priceTiers.standard.toLocaleString()}
                        </div>
                      </div>
                    </div>
                    <span className="p-1.5 rounded-lg bg-slate-100 group-hover:bg-blue-600 group-hover:text-white text-slate-600 transition shrink-0">
                      <Plus className="w-3.5 h-3.5" />
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Center Split / 2D / 3D Canvas Workspace */}
        <main className="flex-1 flex min-w-0 h-full relative">
          {(viewMode === '2d' || viewMode === 'split') && (
            <div
              className={`${
                viewMode === 'split' ? 'w-1/2 border-r border-slate-300' : 'w-full'
              } h-full`}
            >
              <Floorplan2DEditor />
            </div>
          )}

          {(viewMode === '3d' || viewMode === 'split') && (
            <div className={`${viewMode === 'split' ? 'w-1/2' : 'w-full'} h-full`}>
              <Room3DViewer />
            </div>
          )}

          {/* Blank Workspace Entry Launcher: Choose Saved Plan or Start Blank Design */}
          {isBlankWorkspace && !dismissBlankGuide && (
            <div className="absolute inset-0 z-20 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-6">
              <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden">
                <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold flex items-center gap-2">
                      <FolderOpen className="w-5 h-5 text-amber-400" />
                      <span>空白方案 — 選擇您的存檔方案或開始全新設計</span>
                    </h2>
                    <p className="text-xs text-slate-300 mt-0.5">
                      先從下方選擇先前存檔的方案載入畫面，或直接進入空白畫布上傳平面圖與畫牆
                    </p>
                  </div>
                </div>

                <div className="p-6 space-y-5">
                  {/* Saved Plans Section */}
                  <div>
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="text-xs font-bold text-slate-800">
                        我的存檔方案 ({savedVersions.length})
                      </span>
                      <div>
                        <input
                          ref={jsonImportInputRef}
                          type="file"
                          accept=".json"
                          onChange={handleImportJsonFile}
                          className="hidden"
                        />
                        <button
                          onClick={() => jsonImportInputRef.current?.click()}
                          className="text-xs font-bold text-blue-600 hover:text-blue-800 flex items-center gap-1"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>從電腦匯入存檔 (.json)</span>
                        </button>
                      </div>
                    </div>

                    {savedVersions.length === 0 ? (
                      <div className="p-5 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center text-xs text-slate-500">
                        目前瀏覽器尚無已儲存的設計方案。您可以直接開始繪製空白方案、上傳平面圖，或匯入先前下載的 `.json` 存檔。
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto pr-1">
                        {savedVersions.map((ver) => (
                          <button
                            key={ver.id}
                            onClick={() => {
                              loadVersionSnapshot(ver.id);
                              setDismissBlankGuide(true);
                            }}
                            className="group p-3 rounded-xl border border-slate-200 hover:border-blue-600 hover:bg-blue-50/40 bg-white text-left transition flex flex-col justify-between gap-2"
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-extrabold text-slate-900 group-hover:text-blue-700 truncate">
                                  {ver.versionName}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                                    PRICING_TIER_LABELS[ver.pricingTier].badgeColor
                                  }`}
                                >
                                  {PRICING_TIER_LABELS[ver.pricingTier].label}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {ver.projectTitle} • {ver.savedAt}
                              </div>
                            </div>

                            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                              <span className="font-mono font-bold text-slate-800">
                                {ver.summary.totalFloorPing} 坪 • NT${' '}
                                {ver.summary.grandTotal.toLocaleString()}
                              </span>
                              <span className="text-blue-600 font-bold flex items-center gap-0.5 text-[11px]">
                                載入設計
                                <ArrowRight className="w-3 h-3" />
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Start Fresh Actions */}
                  <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setDismissBlankGuide(true);
                          fileInputRef.current?.click();
                        }}
                        className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 transition"
                      >
                        <Upload className="w-3.5 h-3.5 text-blue-600" />
                        <span>上傳 2D 平面圖開始</span>
                      </button>

                      <button
                        onClick={() => {
                          applyPresetLayout('two_bedroom');
                          setDismissBlankGuide(true);
                        }}
                        className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-bold transition"
                      >
                        載入兩房一廳範本
                      </button>
                    </div>

                    <button
                      onClick={() => {
                        setDismissBlankGuide(true);
                        setActiveTool('draw_wall');
                      }}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm flex items-center gap-1.5 transition"
                    >
                      <PenTool className="w-3.5 h-3.5" />
                      <span>進入空白畫布開始畫牆</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>

        {/* Right Sidebar: Live Budget Dashboard & Material/Object Inspector */}
        <BudgetAndInspectorPanel />
      </div>

      {/* Multi-Version Manager & A/B Comparison Modal */}
      <VersionCompareModal
        isOpen={isVersionModalOpen}
        onClose={() => setIsVersionModalOpen(false)}
      />

      {/* Phase 5: Auth, Custom .glb Upload & Designer Matching Modals */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
      />
      <CustomGlbUploadModal
        isOpen={isGlbModalOpen}
        onClose={() => setIsGlbModalOpen(false)}
      />
      {SHOW_DESIGNER_MATCH && (
        <DesignerMatchModal
          isOpen={isDesignerModalOpen}
          onClose={() => setIsDesignerModalOpen(false)}
        />
      )}
    </div>
  );
}

