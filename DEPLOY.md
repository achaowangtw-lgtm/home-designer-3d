# HomeDesigner 3D 網站發布指南（方案一：Vercel + Render / Zeabur + Supabase）

本專案已全面支援雲端環境變數，只需 4 個步驟即可免費上線。

---

## 步驟 1：將專案推送至 GitHub

在專案根目錄（`d:\MyProj\Designer`）開啟終端機執行：

```powershell
git init
git add .
git commit -m "feat: HomeDesigner 3D production ready"
git branch -M main
git remote add origin https://github.com/<你的帳號>/<你的Repo名稱>.git
git push -u origin main
```

---

## 步驟 2：建立免費雲端 PostgreSQL 資料庫（Supabase 或 Neon）

1. 前往 [Supabase](https://supabase.com) 或 [Neon](https://neon.tech) 建立免費專案。
2. 複製資料庫連線字串 `DATABASE_URL`（例如 `postgresql://postgres:密碼@db.xxx.supabase.co:5432/postgres`）。
   > 後端 `backend/database.py` 已內建自動正規化，無論提供 `postgres://` 或 `postgresql://` 皆會自動轉為 SQLAlchemy 支援的 `postgresql+psycopg2://` 格式並自動建立資料表。

---

## 步驟 3：部署 Python FastAPI 後端（Render 或 Zeabur）

### 方式 A：使用 Render（支援 `render.yaml` 一鍵匯入）
1. 登入 [Render](https://render.com) ➔ 點擊 **New +** ➔ **Blueprint**（或 **Web Service**）。
2. 選擇你的 GitHub Repo（若用 Blueprint 會自動讀取根目錄的 `render.yaml` 與 `backend/Dockerfile`）。
3. 在 **Environment Variables** 填入：
   - `DATABASE_URL`：步驟 2 取得的 PostgreSQL 連線字串
   - `HOMEDESIGNER_JWT_SECRET`：一組長隨機字串（Blueprint 會自動產生）
   - `GEMINI_API_KEY`：（選填）伺服器端預設 Gemini Key
   - `ALLOWED_ORIGINS`：待步驟 4 完成後可改為你的 Vercel 網址（預設 `*`）
4. 部署完成後，打開 `https://<你的服務名稱>.onrender.com/health`，看到 `"status": "ok"` 與 `"database_backend": "postgresql"` 即代表成功！

### 方式 B：使用 Zeabur
1. 登入 [Zeabur](https://zeabur.com) ➔ **Create Project** ➔ **Add Service** ➔ **Git** 選擇你的 Repo。
2. 指定 Dockerfile 路徑為 `backend/Dockerfile`，填入上述相同環境變數並綁定免費 `.zeabur.app` 網域即可。

---

## 步驟 4：部署 Next.js 前端（Vercel）

1. 登入 [Vercel](https://vercel.com) ➔ **Add New Project** ➔ 匯入同一個 GitHub Repo。
2. Framework Preset 保持預設 **Next.js**（Root Directory 為 `.`）。
3. 在 **Environment Variables** 新增一筆：
   - **Name**: `NEXT_PUBLIC_API_BASE_URL`
   - **Value**: 步驟 3 取得的公開後端網址（例如 `https://homedesigner-3d-api.onrender.com`，結尾不加 `/`）
4. 點擊 **Deploy**，約 1~2 分鐘即可完成發布，打開產生的 `https://xxx.vercel.app` 網址即可對外使用！
