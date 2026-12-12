@echo off
setlocal
cd /d "%~dp0"
title AXON - Codex Pro
where.exe node.exe >nul 2>&1
if errorlevel 1 (
  echo Node.js 22 or newer is required. Please install Node.js first.
  pause
  exit /b 1
)
node.exe launch.mjs
if errorlevel 1 pause

