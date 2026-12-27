# 철거 블로그(breakandbuild) 숫자 모으기 — 2026-12-27 사용자 "철거 블로그 조회수가 너무 안 나온다". 읽기만 한다.
#   ① content\chulgeo\keywords.tsv 에서 검색량이 빈 키워드를 네이버 검색광고 API 로 조회 ② 철거 크롬(9223)으로 블로그 통계(조회수·유입 검색어) 읽기
#   결과: Drive ClaudeWorkspace\chulgeo-insight\<날짜>\ (volume.txt·volume.json·stats\). 하루 한 번. auto-day 와 2분 지킴이(chulgeo-insight-request.txt)가 부른다.
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Set-Location (Join-Path $PSScriptRoot '..\..')
$date = Get-Date -Format 'yyyy-MM-dd'
. (Join-Path $PSScriptRoot 'lib-drive.ps1')
$drive = Find-MyDrive
$dest = if ($drive) { Join-Path $drive "ClaudeWorkspace\chulgeo-insight\$date" } else { "dumps\chulgeo-insight\$date" }
New-Item -ItemType Directory -Force -Path $dest, 'dumps' | Out-Null

# ---- ① 검색량
$src = 'content\chulgeo\keywords.tsv'
$base = "dumps\title-keywords-$date-chulgeo"
if ((Test-Path $src) -and -not (Test-Path "$base.txt")) {
  $words = @(Get-Content $src -Encoding UTF8 | Where-Object { $_.Trim() -and -not $_.StartsWith('#') } | ForEach-Object {
    $c = $_ -split "`t"; if ($c.Count -lt 3 -or -not $c[2].Trim()) { $c[0].Trim() } } | Where-Object { $_ })
  if ($words.Count) {
    Write-Host "`n[철거 키워드 검색량] $($words.Count)개" -ForegroundColor Cyan
    $q = "dumps\chulgeo-queue-$date.txt"
    [IO.File]::WriteAllLines((Join-Path (Get-Location) $q), [string[]]$words, (New-Object Text.UTF8Encoding($false)))
    & node scripts/title-keywords.mjs --file $q --out "$date-chulgeo" --max 20 2>&1 | ForEach-Object { Write-Host $_ }
  }
}
if (Test-Path "$base.txt") {
  Copy-Item "$base.txt" (Join-Path $dest 'volume.txt') -Force
  Copy-Item "$base.json" (Join-Path $dest 'volume.json') -Force
}

# ---- ② 블로그 통계 (철거 전용 크롬. 로그인한 적 없는 PC 면 건너뛴다)
$prof = Join-Path $env:LOCALAPPDATA 'blog2-chrome'
$out = "dumps\chulgeo-stats\$date"
$first = Join-Path $out '01-today.txt'
$bad = (Test-Path $first) -and ((Get-Content $first -Raw -Encoding UTF8) -match 'nidlogin')
if ((Test-Path $prof) -and ($bad -or -not (Test-Path (Join-Path $out 'index.json')))) {
  Write-Host "`n[철거 블로그 통계] breakandbuild" -ForegroundColor Cyan
  if ($bad) { Get-ChildItem $out -File | Remove-Item -Force -ErrorAction SilentlyContinue }
  . (Join-Path $PSScriptRoot 'lib-detach.ps1')
  try { Invoke-RestMethod 'http://localhost:9223/json/version' -TimeoutSec 3 | Out-Null } catch { Start-AutoChrome -Port 9223 -UserDataDir $prof }
  & node scripts/blog-stats.mjs breakandbuild --out $out --cdp http://localhost:9223 2>&1 | ForEach-Object { Write-Host $_ }
}
if (Test-Path $out) {
  $sd = Join-Path $dest 'stats'
  New-Item -ItemType Directory -Force -Path $sd | Out-Null
  Copy-Item -Path (Join-Path $out '*') -Destination $sd -Recurse -Force
}
Write-Host "철거 블로그 숫자: $dest" -ForegroundColor Green
