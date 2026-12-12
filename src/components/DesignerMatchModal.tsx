'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useDesignerStore } from '@/store/useDesignerStore';
import { apiUrl } from '@/lib/api';
import { getDesignStylePreset } from '@/data/catalog';
import { calculateProjectBudget } from '@/utils/calculator';
import { DesignerInquiryRecord, PartnerDesigner } from '@/types/designer';
import {
  Briefcase,
  CheckCircle2,
  MapPin,
  Send,
  Sparkles,
  Star,
  X,
} from 'lucide-react';

export default function DesignerMatchModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const {
    projectTitle,
    designStyle,
    corners,
    walls,
    rooms,
    furnitures,
    ceilingHeightCm,
    pricingTier,
    includeProtectionAndCleanup,
    includeBasicElectrical,
    customUnitPrices,
    authUser,
    authToken,
  } = useDesignerStore();

  const [designers, setDesigners] = useState<PartnerDesigner[]>([]);
  const [inquiries, setInquiries] = useState<DesignerInquiryRecord[]>([]);
  const [selectedDesigner, setSelectedDesigner] = useState<PartnerDesigner | null>(null);
  const [contactName, setContactName] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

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

  useEffect(() => {
    if (!isOpen) return;
    if (authUser) {
      setContactName((prev) => prev || authUser.name);
      setContactInfo((prev) => prev || authUser.email);
    }

    fetch(apiUrl(`/api/v1/designers?style=${encodeURIComponent(designStyle)}`))
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.designers) {
          setDesigners(data.designers);
          if (data.designers.length > 0 && !selectedDesigner) {
            setSelectedDesigner(data.designers[0]);
          }
        }
      })
      .catch(() => {});

    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    fetch(apiUrl('/api/v1/inquiries'), { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.inquiries) setInquiries(data.inquiries);
      })
      .catch(() => {});
  }, [isOpen, designStyle, authUser, authToken]);

  if (!isOpen) return null;

  const activeStyleName = getDesignStylePreset(designStyle)?.name || '自訂風格';

  const handleSubmitInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDesigner) return;
    setSubmitting(true);
    setSubmitSuccess(null);

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;

      const res = await fetch(apiUrl('/api/v1/inquiries'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          designer_id: selectedDesigner.id,
          designer_name: selectedDesigner.name,
          project_title: projectTitle,
          design_style: designStyle,
          floor_ping: budget.totalFloorPing,
          estimated_budget: budget.grandTotal,
          contact_name: contactName,
          contact_phone_or_email: contactInfo,
          notes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || '送出詢價失敗');

      setSubmitSuccess(`已成功送出詢價需求給「${selectedDesigner.name}」！`);
      setNotes('');
      setInquiries((prev) => [data.inquiry, ...prev]);
    } catch (err) {
      alert(err instanceof Error ? err.message : '無法送出詢價，請確認後端已啟動');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 select-none">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Briefcase className="w-5 h-5 text-emerald-400" />
            <div>
              <h2 className="text-base font-bold">設計師與統包工班媒合詢價中心</h2>
              <p className="text-xs text-slate-400">
                依據您目前的風格（{activeStyleName}）、室內 {budget.totalFloorPing} 坪與預估預算 NT$ {budget.grandTotal.toLocaleString()} 智慧推薦
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 flex min-h-0 overflow-hidden divide-x divide-slate-200">
          {/* Left: Matched Designers Directory */}
          <div className="w-1/2 overflow-y-auto p-5 space-y-3 bg-slate-50">
            <div className="text-xs font-bold text-slate-800">
              為您媒合的合作設計團隊與統包工班 ({designers.length})
            </div>

            {designers.map((d) => {
              const isSelected = selectedDesigner?.id === d.id;
              return (
                <div
                  key={d.id}
                  onClick={() => setSelectedDesigner(d)}
                  className={`p-4 rounded-xl border cursor-pointer transition bg-white ${
                    isSelected
                      ? 'border-blue-600 ring-1 ring-blue-600 shadow-sm'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-10 h-10 rounded-xl text-white font-bold flex items-center justify-center text-sm shrink-0"
                        style={{ backgroundColor: d.avatarColor }}
                      >
                        {d.name.slice(0, 2)}
                      </div>
                      <div>
                        <div className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                          <span>{d.name}</span>
                          {d.isStyleMatch && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold flex items-center gap-0.5">
                              <Sparkles className="w-3 h-3" />
                              風格相符
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                          <span>{d.role}</span>
                          <span className="flex items-center gap-0.5">
                            <MapPin className="w-3 h-3" />
                            {d.location}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-xs font-bold text-amber-600 flex items-center justify-end gap-0.5">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                        {d.rating}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        已完工 {d.completedProjects} 案
                      </div>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {d.highlights.map((h, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold"
                      >
                        {h}
                      </span>
                    ))}
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                    <span className="text-slate-500">參考行情：</span>
                    <span className="font-mono font-bold text-slate-800">
                      {d.pricePerPingRange}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Send Formal Inquiry + History */}
          <div className="w-1/2 overflow-y-auto p-5 space-y-5 bg-white">
            <form onSubmit={handleSubmitInquiry} className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 space-y-1">
                <div className="font-bold text-blue-900">
                  發送正式估價諮詢給：{selectedDesigner?.name || '請先從左側選擇團隊'}
                </div>
                <div className="text-[11px] text-blue-800 font-mono">
                  附帶方案：{projectTitle} • {activeStyleName} • {budget.totalFloorPing} 坪 • 預估 NT$ {budget.grandTotal.toLocaleString()}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">聯絡人姓名</label>
                  <input
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="您的稱呼"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    聯絡電話 / Line ID / Email
                  </label>
                  <input
                    type="text"
                    required
                    value={contactInfo}
                    onChange={(e) => setContactInfo(e.target.value)}
                    placeholder="0912-345-678"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  裝潢需求補充（如預計交屋時間、重點施作項目）
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="例如：預計下個月交屋，想先預約現場丈量並討論客廳木地板與系統櫃報價..."
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg resize-none"
                />
              </div>

              {submitSuccess && (
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{submitSuccess}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !selectedDesigner}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? '送出中...' : '送出方案詢價單（免費媒合）'}</span>
              </button>
            </form>

            {/* Submitted Inquiries History */}
            <div className="pt-4 border-t border-slate-200 space-y-2">
              <div className="text-xs font-bold text-slate-800">
                已送出的媒合詢價紀錄 ({inquiries.length})
              </div>
              {inquiries.length === 0 ? (
                <div className="text-xs text-slate-400 py-3 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  尚無詢價紀錄
                </div>
              ) : (
                <div className="space-y-2">
                  {inquiries.map((inq) => (
                    <div
                      key={inq.id}
                      className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-800 truncate">
                          {inq.designer_name} — {inq.project_title}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {inq.floor_ping} 坪 • NT$ {inq.estimated_budget.toLocaleString()}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold shrink-0">
                        已送出媒合
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
