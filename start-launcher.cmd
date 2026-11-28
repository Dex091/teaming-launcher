@echo off
rem Запуск собранного лаунчера (после npm run build) двойным кликом.
cd /d "%~dp0"
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
