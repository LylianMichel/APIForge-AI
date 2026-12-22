@echo off
setlocal
set "NODE_PORTABLE_DIR=%LOCALAPPDATA%\NodePortable\node-v22.24.0-win-x64"
if not exist "%NODE_PORTABLE_DIR%\node.exe" (
  echo Node portable v22.24.0 absent: %NODE_PORTABLE_DIR% 1>&2
  exit /b 2
)
set "PATH=%NODE_PORTABLE_DIR%;%PATH%"
"%NODE_PORTABLE_DIR%\node.exe" --version
if errorlevel 1 exit /b 3
call "%NODE_PORTABLE_DIR%\npm.cmd" %*
exit /b %ERRORLEVEL%
