@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Wildclass AI setup

rem Lets the Wildclass website use Ollama on this PC and downloads its AI model.
rem To undo this, run wildclass-ai-undo.cmd from the same page.

set "ORIGIN=https://krigol.github.io"
set "MODEL=qwen3.5:4b"
set "OLLAMA_DIR=%LOCALAPPDATA%\Programs\Ollama"
set "OLLAMA=%OLLAMA_DIR%\ollama.exe"

echo Wildclass AI setup
echo.
echo This will:
echo   1. Allow %ORIGIN% to use Ollama on this PC.
echo   2. Restart Ollama.
echo   3. Download the AI model %MODEL%, about 3.3 GB.
echo.

if not exist "%OLLAMA%" (
  echo Ollama wasn't found. Install it from https://ollama.com/download
  echo and then run this file again.
  goto :failed
)

choice /c YN /m "Continue"
if errorlevel 2 exit /b 1

echo.
echo [1/3] Allowing the website...
set "CURRENT="
for /f "tokens=2,*" %%A in ('reg query "HKCU\Environment" /v OLLAMA_ORIGINS 2^>nul ^| find "OLLAMA_ORIGINS"') do set "CURRENT=%%B"
set "UPDATED=%ORIGIN%"
if defined CURRENT (
  set "UPDATED=!CURRENT!,%ORIGIN%"
  set "LIST=,!CURRENT!,"
  if not "!LIST:,%ORIGIN%,=!"=="!LIST!" set "UPDATED=!CURRENT!"
)
setx OLLAMA_ORIGINS "!UPDATED!" >nul || goto :failed
rem setx only reaches new programs, so also set it for the Ollama started below.
set "OLLAMA_ORIGINS=!UPDATED!"

echo [2/3] Restarting Ollama...
taskkill /f /im "ollama app.exe" >nul 2>&1
taskkill /f /im "ollama.exe" >nul 2>&1
if exist "%OLLAMA_DIR%\ollama app.exe" (
  start "" "%OLLAMA_DIR%\ollama app.exe"
) else (
  start "Ollama" /min "%OLLAMA%" serve
)
set /a TRIES=0
:wait
"%OLLAMA%" list >nul 2>&1 && goto :ready
set /a TRIES+=1
if %TRIES% geq 30 (
  echo Ollama didn't start. Open it from the Start menu, then run this file again.
  goto :failed
)
timeout /t 1 /nobreak >nul
goto :wait

:ready
echo [3/3] Downloading the AI model. This can take a while...
"%OLLAMA%" pull %MODEL% || goto :failed

echo.
echo All done. Go back to Wildclass and check the connection.
pause
exit /b 0

:failed
echo.
echo Setup didn't finish.
pause
exit /b 1
