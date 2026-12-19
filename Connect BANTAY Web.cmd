@echo off
setlocal
cd /d "%~dp0"
where ffmpeg >nul 2>&1 || goto missing
where ffprobe >nul 2>&1 || goto missing
if not exist ".venv\Scripts\python.exe" (
  uv venv --python 3.11 || goto missing
)
uv pip install -r requirements.txt || goto missing
".venv\Scripts\python.exe" -m scripts.web
if errorlevel 1 pause
exit /b
:missing
echo Install uv and FFmpeg including ffprobe. See README.md
pause
