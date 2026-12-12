'use client';

import React, { useState } from 'react';
import { useDesignerStore } from '@/store/useDesignerStore';
import { apiUrl } from '@/lib/api';
import { Box, Upload, X } from 'lucide-react';

export default function CustomGlbUploadModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const { authToken, addCustomGlbModel, placeCustomGlbFurniture } = useDesignerStore();
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [widthCm, setWidthCm] = useState('120');
  const [depthCm, setDepthCm] = useState('60');
  const [heightCm, setHeightCm] = useState('85');
  const [price, setPrice] = useState('18000');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('請選擇一個 .glb 或 .gltf 3D 模型檔案');
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('name', name.trim() || file.name.replace(/\.(glb|gltf)$/i, ''));
      formData.append('category', 'living_room');
      formData.append('width_cm', widthCm);
      formData.append('depth_cm', depthCm);
      formData.append('height_cm', heightCm);
      formData.append('default_price', price);

      const headers: Record<string, string> = {};
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }

      const res = await fetch(apiUrl('/api/v1/models/upload'), {
        method: 'POST',
        headers,
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || '上傳 3D 模型失敗');
      }

      addCustomGlbModel(data.model);
      placeCustomGlbFurniture(data.model);
      setFile(null);
      setName('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '上傳失敗，請確認後端已啟動');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 select-none">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Box className="w-5 h-5 text-purple-400" />
            <div>
              <h2 className="text-sm font-bold">上傳外部高精度 3D 模型 (.glb / .gltf)</h2>
              <p className="text-[11px] text-slate-400">
                匯入品牌或 Sketchfab / Blender 模型，自動縮放並加入估價清單
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleUpload} className="p-5 space-y-3.5 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">
              選擇 3D 模型檔案 (.glb / .gltf)
            </label>
            <input
              type="file"
              accept=".glb,.gltf"
              onChange={(e) => {
                const picked = e.target.files?.[0] || null;
                setFile(picked);
                if (picked && !name) {
                  setName(picked.name.replace(/\.(glb|gltf)$/i, ''));
                }
              }}
              className="w-full text-xs border border-slate-300 rounded-lg p-1.5 bg-slate-50"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">家具名稱</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：設計師單人休閒椅"
              className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-slate-600 mb-1">寬度 W (cm)</label>
              <input
                type="number"
                value={widthCm}
                onChange={(e) => setWidthCm(e.target.value)}
                className="w-full px-2 py-1.5 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">深度 D (cm)</label>
              <input
                type="number"
                value={depthCm}
                onChange={(e) => setDepthCm(e.target.value)}
                className="w-full px-2 py-1.5 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">高度 H (cm)</label>
              <input
                type="number"
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                className="w-full px-2 py-1.5 border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              預估單價 (NT$)
            </label>
            <input
              type="number"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono"
            />
          </div>

          {error && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 font-medium">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={uploading}
            className="w-full py-2.5 px-4 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            <span>{uploading ? '上傳中...' : '上傳並直接放入 3D 房間'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
