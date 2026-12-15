@echo off
REM PlantTwin 3.0 - one-click launcher.
REM Starts the API and the built web preview in their own windows so they keep
REM running after this script exits, then opens the prototype in the browser.
setlocal
cd /d "%~dp0"

echo.
echo  PlantTwin 3.0 - starting
echo  ----------------------------------------

REM free the two ports if something stale is still holding them
for %%P in (8000 4173) do (
  for /f "tokens=5" %%I in ('netstat -ano ^| findstr /r /c:":%%P .*LISTENING"') do (
    echo  port %%P held by pid %%I - stopping it
    taskkill /f /pid %%I >nul 2>&1
  )
)

echo  [1/2] API       http://127.0.0.1:8000
REM /d on start sets the working directory; nested cd quotes inside cmd /c break
REM on paths that contain spaces.
start "PlantTwin API" /min /d "%~dp0apps\api" cmd /c "set DATABASE_URL=sqlite:///./data/planttwin.db && python -m uvicorn app.main:app --host 0.0.0.0 --port 8000"

echo  waiting for the API to answer...
set /a tries=0
:waitapi
timeout /t 2 >nul
set /a tries+=1
curl -s -o nul http://127.0.0.1:8000/api/health && goto apiup
if %tries% lss 15 goto waitapi
echo  WARNING: API did not answer in 30 s. Check the "PlantTwin API" window.
goto web
:apiup
echo  API is up.

:web
echo  [2/2] Web       http://127.0.0.1:4173
start "PlantTwin Web" /min /d "%~dp0apps\web" cmd /c "node node_modules\vite\bin\vite.js preview --port 4173 --host 0.0.0.0"

timeout /t 5 >nul
start "" http://127.0.0.1:4173

echo.
echo  Open:  http://127.0.0.1:4173
echo  Theme: top-right of the header - [dark] [light]
echo  Close the two minimised windows to stop the servers.
echo.
endlocal
