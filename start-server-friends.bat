@echo off
chcp 65001 > nul
cd /d "%~dp0"
title hottewaita server (friends)
set HW_BIND=hamachi
node server\index.js
pause
