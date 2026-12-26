@echo off
rem Opens the settings file in Notepad. A double click on the file itself would
rem run it as a Windows script.
setlocal
title RTF Technologies - parametrler
if exist "%~dp0site\settings.js" (
  start "" "%SystemRoot%\System32\notepad.exe" "%~dp0site\settings.js"
  exit /b
)
chcp 65001 >nul
echo.
echo   Parametr faylı tapılmadı: site\settings.js
echo.
echo   Çox güman ki, bu faylı ZIP-in içindən açmısınız.
echo   ZIP faylına sağ düymə ilə klikləyin, "Extract All" seçin,
echo   sonra yeni qovluqda bu fayla iki dəfə klikləyin.
echo.
echo   Qovluq çıxarılıbsa, settings.js faylı silinib və ya köçürülüb.
echo   Onu ZIP-dən yenidən çıxarın. Sayt onsuz da açılır,
echo   amma əlaqə yerləri boş qalır.
echo.
echo   Bu pəncərəni bağlamaq üçün istənilən düyməni basın.
pause >nul
