@echo off
chcp 65001 > nul
cd /d "%~dp0"
title hottewaita server
node server\index.js
pause
