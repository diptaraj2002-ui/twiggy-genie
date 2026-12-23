@echo off
setlocal
cd /d "%~dp0"
set "NODE_EXE="
if exist ".node-path" set /p NODE_EXE=<".node-path"
if not exist "%NODE_EXE%" set "NODE_EXE="
for /f "delims=" %%i in ('where node.exe 2^>nul') do if not defined NODE_EXE set "NODE_EXE=%%i"
if not defined NODE_EXE for /d %%i in ("%ProgramFiles%\WindowsApps\OpenAI.CodexPrimaryRuntime*") do if exist "%%i\dependencies\node\bin\node.exe" set "NODE_EXE=%%i\dependencies\node\bin\node.exe"
if not defined NODE_EXE (
 echo Install Node.js 24 from https://nodejs.org then reopen this launcher.
 pause
 exit /b 1
)
set "ENABLE_GEMINI=0"
set "HOST=127.0.0.1"
set "PORT=4317"
set "OPEN_BROWSER=1"
if /i "%~1"=="check" (
 "%NODE_EXE%" tests\smoke.js
 exit /b
)
"%NODE_EXE%" server.js
if errorlevel 1 pause

