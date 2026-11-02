@echo off
chcp 65001 >nul
cd /d "%~dp0"
call npm ci
if errorlevel 1 exit /b 1
call npm run deploy
if errorlevel 1 (
  echo Deployment failed. Review the error above.
  pause
  exit /b 1
)
echo Deployment completed. Admin: /admin
pause
