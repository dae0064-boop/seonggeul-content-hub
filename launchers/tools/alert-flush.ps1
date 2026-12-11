# 미뤄 둔 알림 띄우기 (2026-12-11 사용자 "다른 작업 중에는 알림이 먼저 뜨지 않도록").
#   alert.ps1 이 토스트를 못 띄운 PC 에서만 dumps\alert-queue.txt 에 쌓인다. sleeper.ps1(5분마다)이 부른다.
#   사람이 5분 넘게 마우스·키보드를 안 만졌을 때만, 쌓인 알림을 한 창으로 모아 한 번 띄운다. 만지고 있으면 그대로 둔다.
$ErrorActionPreference = 'SilentlyContinue'
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$q = Join-Path $repo 'dumps\alert-queue.txt'
if (-not (Test-Path $q)) { exit 0 }
. (Join-Path $PSScriptRoot 'lib-idle.ps1')
if (Test-UserBusy 300) { exit 0 }
$rows = @(Get-Content $q -Encoding UTF8 | Where-Object { $_ })
Remove-Item $q -Force
if (-not $rows.Count) { exit 0 }
$text = ($rows | Select-Object -Last 8 | ForEach-Object { $c = $_ -split "`t"; "[$($c[0].Substring(11, 5))] $($c[1])`n  $(($c[2] -replace ' ⏎ ', "`n  "))" }) -join "`n`n"
if ($rows.Count -gt 8) { $text = "(앞의 $($rows.Count - 8)건 생략)`n`n" + $text }
$m = $text -replace "'", "''"
$cmd = "(New-Object -ComObject WScript.Shell).Popup('$m', 0, '성글벙글 알림 $($rows.Count)건', 48) | Out-Null"
$enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($cmd))
Start-Process powershell -WindowStyle Hidden -ArgumentList @('-NoProfile', '-EncodedCommand', $enc)
