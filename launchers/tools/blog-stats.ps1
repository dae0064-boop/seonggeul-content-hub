# 내 블로그 통계를 하루 한 번 읽어 Drive 로 올린다 (읽기만 한다). 2026-10-02 사용자 승인.
# 블로그 아이디: content/research/my-blog.txt 첫 줄 (# 은 설명). Claude 가 Drive 에서 읽고 글감·제목에 반영한다.
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Set-Location (Join-Path $PSScriptRoot '..\..')
$f = 'content\research\my-blog.txt'
if (-not (Test-Path $f)) { exit 0 }
$id = @(Get-Content $f -Encoding UTF8 | ForEach-Object { ($_ -replace '#.*$', '').Trim() } | Where-Object { $_ })[0]
if (-not $id) { exit 0 }
$date = Get-Date -Format 'yyyy-MM-dd'
$out = "dumps\blog-stats\$date"
# 오늘 통계를 이미 읽었어도, 누락 검사가 예전 방식(1페이지 밖을 나누지 않음)이면 누락 검사만 다시 한다 (2026-11-09 — 바뀐 검사를 그날 낮 catchup 이 바로 돌리게)
$nurak = Join-Path $out 'nurak.txt'
$statsDone = Test-Path (Join-Path $out 'index.json')
# 2026-12-21 고장 — 네이버 로그인이 풀린 채 읽은 날은 index.json 이 남아(내용은 로그인 화면) 로그인한 뒤에도 '오늘 이미 했음'으로 건너뛰었다. 로그인 화면이 찍혔으면 다시 읽는다
$todayTxt = Join-Path $out '01-today.txt'
if ($statsDone -and (Test-Path $todayTxt) -and ((Get-Content $todayTxt -Raw -Encoding UTF8) -match 'nidlogin')) {
  Write-Host '[내 블로그 통계] 아까는 로그인 화면이었어요 — 다시 읽어요' -ForegroundColor Yellow
  Get-ChildItem $out -File | Where-Object { $_.Name -notmatch '^(nurak|rank)\.' } | Remove-Item -Force -ErrorAction SilentlyContinue
  $statsDone = $false
}
$nurakNew = (Test-Path $nurak) -and ((Get-Content $nurak -Raw -Encoding UTF8) -match '1페이지 밖')
$rankDone = Test-Path (Join-Path $out 'rank.txt')   # 2026-11-13 새 글 검색 순위 추적
if ($statsDone -and $nurakNew -and $rankDone) { exit 0 }  # 오늘 이미 했음
if (-not $statsDone) {
  Write-Host "`n[내 블로그 통계] $id" -ForegroundColor Cyan
  # 2026-12-16 고장 — 글을 미리 다 예약해 둔 날은 draft-day·tistory-day 가 크롬을 켜기 전에 끝나, 쉬는 크롬이 꺼진 채로 통계를 읽다 실패했다 (12/7~12/13·12/16 통계 없음). 먼저 켠다
  . (Join-Path $PSScriptRoot 'lib-detach.ps1'); Start-AutoChromeIfDown
  & node scripts/blog-stats.mjs $id --out $out 2>&1 | ForEach-Object { Write-Host $_ }
}
# 검색 누락 검사 (2026-11-03 사용자 승인) — 어제·그제 글이 네이버 블로그 검색에 나오는지. 결과 nurak.txt 가 같은 폴더로 Drive 에 올라간다. 실패해도 넘어간다
if (-not ($statsDone -and $nurakNew)) { & node scripts/nurak-check.mjs $id --out $out 2>&1 | ForEach-Object { Write-Host $_ } }
# 새 글 검색 순위 (2026-11-13 사용자 "순위 추적도 진행해줘") — 1·3·7일 전 생활보장 글의 메인 키워드 블로그 탭 순위·통합검색. rank.txt 가 같은 폴더로, 누적은 Drive research\rank-log.tsv. 실패해도 넘어간다
if (-not $rankDone) {
  . (Join-Path $PSScriptRoot 'lib-drive.ps1'); $rd = Find-MyDrive
  $rlog = if ($rd) { Join-Path $rd 'ClaudeWorkspace\research\rank-log.tsv' } else { 'dumps\rank-log.tsv' }
  & node scripts/rank-track.mjs $id --out $out --log $rlog 2>&1 | ForEach-Object { Write-Host $_ }
}
. (Join-Path $PSScriptRoot 'lib-drive.ps1')
$drive = Find-MyDrive
if ($drive -and (Test-Path $out)) {
  $dest = Join-Path $drive "ClaudeWorkspace\blog-stats\$date"
  New-Item -ItemType Directory -Force -Path $dest | Out-Null
  Copy-Item -Path (Join-Path $out '*') -Destination $dest -Recurse -Force
  Write-Host "Drive 로 올렸어요: $dest" -ForegroundColor Green
}
