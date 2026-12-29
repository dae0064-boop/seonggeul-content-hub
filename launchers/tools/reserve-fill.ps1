# 네이버 예약 빈자리 채우기 (2026-12-26 — 네이버는 예약 글을 100건까지만 받는다. 미리 써 둔 1월 원고 350편이 다 못 들어감).
#   auto-day.cmd 끝에서 매일 부른다. 내일부터 60일 안의 원고 중 .done 이 없는 글이 있는 가장 이른 날짜 3개를 골라
#   reserve-dates.ps1 -Fill 을 따로 띄운다 (다른 작업이 끝나고 10:30 이 지나면 시작, 한도가 차면 멈춤). 하루 10편이 발행되니 하루 10편쯤 채워진다.
#   날짜 지정 예약이 돌고 있으면 그 뒤에 줄을 선다(reserve-dates 가 기다림). 이미 줄 선 채우기(-Fill)가 있으면 하지 않는다 (2026-12-29 — 예약이 길어지면 채우기가 통째로 빠졌다). -DryRun 이면 고른 날짜만 보여 준다.
param([switch]$DryRun)
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Set-Location $repo
. (Join-Path $PSScriptRoot 'lib-drive.ps1')
. (Join-Path $PSScriptRoot 'lib-detach.ps1')
$drive = Find-MyDrive
if (-not $drive) { Write-Host '예약 채우기: Google Drive 를 찾지 못해 건너뜀'; exit 0 }
$dates = @(foreach ($k in 1..60) {
  $d = (Get-Date).AddDays($k).ToString('yyyy-MM-dd')
  $left = @(Get-ChildItem "content\posts\$d-*.md" -ErrorAction SilentlyContinue | Where-Object { -not (Select-String -Path $_.FullName -Pattern '^draft_only:\s*\S' -Quiet) -and -not (Test-Path (Join-Path $drive "ClaudeWorkspace\run-locks\$d\$($_.BaseName).done")) })
  if ($left.Count) { $d }
}) | Select-Object -First 3
if (-not $dates) { Write-Host '예약 채우기: 앞으로 예약할 원고가 없어요'; exit 0 }
Write-Host "예약 채우기: $($dates -join ', ')"
if ($DryRun) { exit 0 }
if (@(Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(powershell|pwsh)' -and $_.CommandLine -match 'reserve-dates\.ps1.*-Fill' }).Count) { Write-Host '빈자리 채우기가 이미 기다리거나 돌고 있어 건너뜀'; exit 0 }
Start-Detached powershell.exe -ArgumentList '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $PSScriptRoot 'reserve-dates.ps1')`"", '-Dates', ($dates -join ','), '-Fill'
exit 0
