@echo off
echo Starting MailMind Backend and Frontend...

start "MailMind Backend (FastAPI)" cmd /k ".\backend\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload"
start "MailMind Frontend (Vite)" cmd /k "npm --prefix frontend run dev"

echo.
echo ======================================================
echo MailMind is running!
echo   Frontend: http://localhost:8443
echo   Backend Swagger Docs: http://localhost:8000/api/docs
echo ======================================================
pause

