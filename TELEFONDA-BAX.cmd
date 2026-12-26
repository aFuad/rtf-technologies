@echo off
rem Until the server runs, this file prints nothing and stays with the computer's
rem own code page: cmd.exe is less reliable with UTF-8. Only a message needs it.
setlocal
title RTF Technologies - telefon
set "PROBLEM="
if not exist "%~dp0tools\serve.mjs" set "PROBLEM=folder"
if not defined PROBLEM (
  node -e "process.exit(parseInt(process.versions.node) >= 22 ? 0 : 1)" >nul 2>nul || set "PROBLEM=node"
)
if not defined PROBLEM (
  node "%~dp0tools\serve.mjs" --phone
  pause
  exit /b
)
chcp 65001 >nul
echo.
if "%PROBLEM%"=="folder" (
  echo   Bu fayl saytın qovluğunu tapmadı.
  echo.
  echo   Çox güman ki, onu ZIP-in içindən açmısınız.
  echo   ZIP faylına sağ düymə ilə klikləyin, "Extract All" seçin,
  echo   sonra yeni qovluqda bu fayla iki dəfə klikləyin.
) else (
  echo   Node.js proqramı tapılmadı və ya çox köhnədir.
  echo   Onu bir dəfə quraşdırmaq lazımdır, pulsuzdur:
  echo.
  echo   1. Brauzerdə https://nodejs.org ünvanını açın.
  echo   2. "LTS" yazılmış versiyanı Windows üçün yükləyin.
  echo   3. Yüklənən faylı açın, heç nəyi dəyişmədən "Next" basın,
  echo      sonra "Install", sonda "Finish".
  echo   4. Bu pəncərəni bağlayın və faylı yenidən açın.
  echo.
  echo   Artıq quraşdırmısınızsa, kompüteri yenidən başladın.
  echo   Ətraflı: OXU-MENI.txt, 4-cü hissə.
)
echo.
echo   Bu pəncərəni bağlamaq üçün istənilən düyməni basın.
pause >nul
