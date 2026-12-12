@echo off
chcp 65001 >nul
echo Starting HomeDesigner 3D Frontend (http://localhost:3001) and FastAPI Backend (http://127.0.0.1:8000)...
start "HomeDesigner FastAPI Backend" cmd /k "python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload"
start "HomeDesigner Next.js Frontend" cmd /k "npx next dev -p 3001"
echo Done! Open http://localhost:3001 in your browser.
