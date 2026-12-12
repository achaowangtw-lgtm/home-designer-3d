import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'HomeDesigner 3D — 平面圖轉 3D 居家裝潢與即時估價系統',
  description: '上傳 2D 平面圖，即時生成 3D 立體空間、拖拉擺放家具並試算軟硬裝預算',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-Hant">
      <body className="bg-slate-100 text-slate-900 antialiased">{children}</body>
    </html>
  );
}

