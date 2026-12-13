@echo off
cd /d "%~dp0"
set "PYTHON=py -3"
py -3 -V >nul 2>&1 || set "PYTHON=python"
%PYTHON% -c "import sys;sys.exit(sys.version_info<(3,11))"
if errorlevel 1 (
 echo Install Python 3.11 or later and try again.
 pause
 exit /b 1
)
%PYTHON% -m pip install -r requirements.txt
if errorlevel 1 (
 pause
 exit /b 1
)
%PYTHON% launch.py
pause
