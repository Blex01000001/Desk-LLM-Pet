@echo off
rem Double-click to update DeskLLMPet from GitHub and then start it.
rem Keep this file ASCII-only: cmd.exe misreads other text on some code pages.
setlocal
title DeskLLMPet
cd /d "%~dp0"

where git >nul 2>nul || (
  echo Git was not found. Install it from https://git-scm.com/downloads and try again.
  pause
  exit /b 1
)
where node >nul 2>nul || (
  echo Node.js was not found. Install the LTS version from https://nodejs.org/ and try again.
  pause
  exit /b 1
)

rem The update may replace this file while it runs, so cmd.exe must already
rem have read everything that is left: keep it all inside this one block.
(
  node "scripts\update-and-start.js" || pause
  exit /b
)
