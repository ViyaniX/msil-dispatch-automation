@echo off
cd /d "%~dp0"
if not exist "node_modules\zod" call npm ci
if errorlevel 1 goto failure
if not exist "out\index.html" (
  if not exist "node_modules\next" call npm ci
  if errorlevel 1 goto failure
  call npm run build
  if errorlevel 1 goto failure
)
python -m pip install -r requirements.txt
if errorlevel 1 goto failure
start "" http://127.0.0.1:8050
python app.py
pause
exit /b
:failure
echo Setup failed. Check Node.js, Python and the messages above.
pause
exit /b 1
