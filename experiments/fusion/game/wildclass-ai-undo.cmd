@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Wildclass AI undo

rem Reverses wildclass-ai-setup.cmd. Ollama itself stays installed.

set "ORIGIN=https://krigol.github.io"
set "MODEL=qwen3.5:4b"
set "OLLAMA=%LOCALAPPDATA%\Programs\Ollama\ollama.exe"

set "CURRENT="
for /f "tokens=2,*" %%A in ('reg query "HKCU\Environment" /v OLLAMA_ORIGINS 2^>nul ^| find "OLLAMA_ORIGINS"') do set "CURRENT=%%B"
if not defined CURRENT goto :model

rem Rebuild the list without the Wildclass address.
set "REST=,!CURRENT!,"
set "REST=!REST:,%ORIGIN%,=,!"
if "!REST:~0,1!"=="," set "REST=!REST:~1!"
if defined REST if "!REST:~-1!"=="," set "REST=!REST:~0,-1!"

if defined REST (
  setx OLLAMA_ORIGINS "!REST!" >nul || goto :failed
) else (
  reg delete "HKCU\Environment" /v OLLAMA_ORIGINS /f >nul || goto :failed
)
echo Removed %ORIGIN% from the websites that may use Ollama.
echo This takes effect after you sign out of Windows or restart it.

:model
if exist "%OLLAMA%" (
  choice /c YN /m "Also delete the AI model %MODEL% and free about 3.3 GB"
  if not errorlevel 2 "%OLLAMA%" rm %MODEL%
)
echo Done.
pause
exit /b 0

:failed
echo The setting couldn't be changed.
pause
exit /b 1
