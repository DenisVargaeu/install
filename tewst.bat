@echo off
setlocal EnableDelayedExpansion

set "URL=https://github.com/prusa3d/PrusaSlicer/releases/download/version_2.9.5/PrusaSlicer-2.9.5.zip"
set "ZIP=%TEMP%\PrusaSlicer-2.9.5.zip"
set "INSTALLDIR=%LOCALAPPDATA%\PrusaSlicer"

echo.

if exist "%ZIP%" (
    echo ZIP uz existuje, preskakujem stahovanie.
) else (
    echo Stahujem PrusaSlicer 2.9.5...
    powershell -Command "Invoke-WebRequest '%URL%' -OutFile '%ZIP%'"
)

if not exist "%ZIP%" (
    echo Chyba: ZIP sa nepodarilo stiahnut.
    pause
    exit /b 1
)

echo.
echo Rozbalujem...

if exist "%INSTALLDIR%" (
    rmdir /s /q "%INSTALLDIR%"
)

mkdir "%INSTALLDIR%"

powershell -Command "Expand-Archive -Path '%ZIP%' -DestinationPath '%INSTALLDIR%' -Force"

echo.
echo Hladam PrusaSlicer.exe...

set "EXE="

for /r "%INSTALLDIR%" %%F in (*.exe) do (
    if /I "%%~nxF"=="PrusaSlicer.exe" set "EXE=%%F"
    if /I "%%~nxF"=="prusa-slicer.exe" set "EXE=%%F"
)

if not defined EXE (
    echo Chyba: PrusaSlicer.exe nebol najdeny.
    pause
    exit /b 1
)

echo Najdene:
echo %EXE%

echo.
echo Vytvaram skratku na ploche...

powershell -Command "$ws=New-Object -ComObject WScript.Shell; $s=$ws.CreateShortcut('%USERPROFILE%\Desktop\PrusaSlicer.lnk'); $s.TargetPath='%EXE%'; $s.WorkingDirectory=(Split-Path '%EXE%'); $s.IconLocation='%EXE%'; $s.Save()"

echo.
echo Hotovo!
echo.
echo Instalovane do:
echo %INSTALLDIR%
echo.
echo Skratka vytvorena na ploche.

pause