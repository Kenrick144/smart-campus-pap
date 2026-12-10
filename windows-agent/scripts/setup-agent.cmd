@echo off
setlocal
"%~dp0provisioning\SmartCampus.Agent.Provisioning.exe" --setup
if errorlevel 1 pause
endlocal
