@echo off
setlocal
set "CONTROL_PLANE_API_KEY="
set "CONTROL_PLANE_CLIENT_KEY="
set "OPENAI_ADMIN_KEY="
cd /d "%~dp0.."
if exist "%LOCALAPPDATA%\NodePortable\node-v22.24.0-win-x64\node.exe" (
  "%LOCALAPPDATA%\NodePortable\node-v22.24.0-win-x64\node.exe" dist\mcp.js
) else (
  node dist\mcp.js
)
