@echo off
cd /d "%~dp0"
findstr /x /c:".cursor/" ..\..\.git\info\exclude >nul 2>&1 || echo .cursor/>> ..\..\.git\info\exclude

git remote get-url origin >nul 2>&1 && git remote set-url origin https://github.com/nguyennga9618-sys/Dongbo.git || git remote add origin https://github.com/nguyennga9618-sys/Dongbo.git

for /f "delims=" %%i in ('git rev-parse --git-dir') do set GITDIR=%%i

if exist "%GITDIR%\MERGE_HEAD" (
    echo Dang ket merge do. Xu ly truoc, khong sync.
    pause & exit /b 1
)
if exist "%GITDIR%\rebase-merge" (
    echo Dang ket rebase do. Xu ly truoc, khong sync.
    pause & exit /b 1
)
if exist "%GITDIR%\rebase-apply" (
    echo Dang ket rebase do. Xu ly truoc, khong sync.
    pause & exit /b 1
)

REM 1. Commit local truoc (commit nam trong reflog, khong mat am tham)
git add -A
git diff --cached --quiet || git commit -m "update"

git rev-parse HEAD >nul 2>&1 || (
    echo Chua co commit de dong bo.
    pause & exit /b 1
)

REM 2. Lan dau thi push -u. Lan sau pull roi push.
git rev-parse --abbrev-ref "@{u}" >nul 2>&1
if errorlevel 1 (
    git push -u origin HEAD && echo Dongbo: da dong bo
    pause & exit /b 0
)

git pull --rebase || (
    echo Pull bi conflict. Thay doi cua ban van nam trong commit local, khong mat.
    echo Giai quyet conflict roi chay: git rebase --continue
    pause & exit /b 1
)

git push && echo Dongbo: da dong bo
pause
