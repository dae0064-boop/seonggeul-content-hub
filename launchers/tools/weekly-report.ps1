# 주간 블로그 리포트 자료 (2026-12-17 사용자 — "매주 토·일에 주간 리포트, 1월부터"). 정본 routines\weekly-report.md
#   ① PC 가 꺼져 있던 날의 네이버 유입·검색어를 나중에 채운다 (읽기만) ② 가장 최근에 끝난 월~토를 앞 주와 견준 weekly.md 를 만든다 → Drive
#   매일 돌아도 된다 — 빠진 날이 없으면 크롬을 켜지 않고, 리포트는 같은 자료면 같은 내용이 다시 나온다. 실패해도 다른 작업을 막지 않는다.
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Set-Location (Join-Path $PSScriptRoot '..\..')
$f = 'content\research\my-blog.txt'
if (-not (Test-Path $f)) { exit 0 }
$id = @(Get-Content $f -Encoding UTF8 | ForEach-Object { ($_ -replace '#.*$', '').Trim() } | Where-Object { $_ })[0]
if (-not $id) { exit 0 }
Write-Host "`n[주간 리포트]" -ForegroundColor Cyan
$past = 'dumps\blog-stats-past'
$missing = @(1..21 | Where-Object { -not (Test-Path (Join-Path $past ((Get-Date).AddDays(-$_).ToString('yyyy-MM-dd') + '.json'))) })
if ($missing.Count) {
  . (Join-Path $PSScriptRoot 'lib-detach.ps1'); Start-AutoChromeIfDown
  & node scripts/blog-stats-backfill.mjs $id --days 21 --out $past 2>&1 | ForEach-Object { Write-Host $_ }
}
. (Join-Path $PSScriptRoot 'lib-drive.ps1')
$drive = Find-MyDrive
$nodeArgs = @('scripts/weekly-report.mjs', '--src', 'dumps')
if ($drive) { $nodeArgs += @('--src', (Join-Path $drive 'ClaudeWorkspace')) }   # 이 PC 에서 지워진 날은 Drive 기록으로
& node @nodeArgs 2>&1 | ForEach-Object { Write-Host $_ }
if ($drive) {
  foreach ($sub in 'weekly', 'blog-stats-past') {
    if (-not (Test-Path "dumps\$sub")) { continue }
    $dest = Join-Path $drive "ClaudeWorkspace\$sub"
    New-Item -ItemType Directory -Force -Path $dest | Out-Null
    Copy-Item -Path "dumps\$sub\*" -Destination $dest -Recurse -Force
  }
  Write-Host 'Drive 로 올렸어요: ClaudeWorkspace\weekly' -ForegroundColor Green
}
