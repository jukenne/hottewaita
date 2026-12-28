@echo off
chcp 65001 > nul
cd /d "%~dp0"
title Strata server
node server\index.js
pause
