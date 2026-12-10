@echo off
setlocal
cd /d "%~dp0"
where npm.cmd >nul 2>&1 || goto missing
where python.exe >nul 2>&1 || goto missing
if not exist ".v3venv\Scripts\python.exe" (
  python -m venv .v3venv || goto failed
)
".v3venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r requirements-v3.txt || goto failed
if not exist "node_modules\.bin\vite.cmd" (
  call npm ci || goto failed
)
call npm run build || goto failed
".v3venv\Scripts\python.exe" server.py --open || goto failed
exit /b 0
:missing
echo Install Python 3.11 or newer and Node 22.12 or newer with npm, then run START.bat again.
pause
exit /b 1
:failed
echo Cinema Stub Studio could not start. Review the error above.
pause
exit /b 1
