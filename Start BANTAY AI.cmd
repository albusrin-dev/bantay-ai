@echo off
setlocal
cd /d "%~dp0"
title BANTAY AI
where node >nul 2>&1 || goto missing
where ffmpeg >nul 2>&1 || goto missing
where ffprobe >nul 2>&1 || goto missing
if not exist ".venv\Scripts\python.exe" (
    where uv >nul 2>&1 || goto missing
    uv venv --python 3.11 || goto failed
)
if not exist ".venv\Scripts\uvicorn.exe" (
    uv pip install -r requirements.txt || goto failed
)
if not exist "node_modules\next\dist\bin\next" (
    call npm.cmd ci || goto failed
)
".venv\Scripts\python.exe" scripts\launch.py
if errorlevel 1 goto failed
exit /b 0
:missing
echo Install Node.js, FFmpeg including ffprobe, and uv. See README.md.
:failed
echo BANTAY AI could not start. Check the messages above.
pause
exit /b 1
