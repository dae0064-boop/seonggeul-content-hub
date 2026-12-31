# 2분 지킴이 — 작업 스케줄러 SeonggeulGomsRequest(이름만 예전 그대로)가 하루 종일 2분마다 부른다. PC 를 깨우지 않는다.
#   Drive ClaudeWorkspace 의 요청 파일만 본다: reserved-look · reserved-redo · threads-probe · reserve-request(날짜 지정 예약) · matjip-request(맛집 임시저장) · stats-request(블로그 통계 다시 읽기) · chrome-login-request(로그인용 크롬 창 열기).
#   2026-11-26 사용자: 곰스(GOMS)·심의는 쓰지 않는다 — 예전 goms-request.txt 처리(곰스 로그인·등록·승인 읽기)는 지웠다.
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Set-Location $repo
. (Join-Path $PSScriptRoot 'lib-drive.ps1')
$drive = Find-MyDrive
if (-not $drive) { exit 0 }
$ws = Join-Path $drive 'ClaudeWorkspace'
$req = Join-Path $ws 'goms-request.txt'
# 2026-11-13 사용자 "PC 켜놨어 지금 바로 해봐": 10분마다 도는 이 작업이 예약 글 찾기(읽기만) 요청도 본다 (catchup 22시를 기다리지 않게)
$rlq = Join-Path $ws 'reserved-look-request.txt'
# 파일에 '철거' 가 있으면 철거 블로그 예약 목록을 읽는다 (예: "철거 2026-11-23", 2026-11-23) — 기다릴 수 있어 따로 띄운다
if (Test-Path $rlq) { try {
  $rlt = Get-Content $rlq -Raw -Encoding UTF8; Remove-Item $rlq -Force
  if ($rlt -match '철거') {
    $rld = (([regex]::Matches($rlt, '\d{4}-\d{2}-\d{2}') | ForEach-Object { $_.Value }) -join ',')
    . (Join-Path $PSScriptRoot 'lib-detach.ps1')
    $rla = @('-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $PSScriptRoot 'reserved-look.ps1')`"", '-Chulgeo', '-Dates', $rld)
    if ($rlt -match '겹침정리') { $rla += '-Dedupe' }
    git -C $repo pull -q --ff-only 2>$null   # 2026-12-31: 고친 지우기 확인을 새로 받아 쓰게
    Start-Detached powershell.exe -ArgumentList $rla
  } else { & (Join-Path $PSScriptRoot 'reserved-look.ps1') | Out-Null }
} catch { } }
# 같은 날 사용자 "모두 수정해": reserved-redo-request.txt (첫 줄 = 날짜들, 쉼표) → 예약 글 지우고 새 그림으로 다시 예약. 오래 걸려 따로 띄운다(작업 시간 제한에 같이 꺼지지 않게)
$rrq = Join-Path $ws 'reserved-redo-request.txt'
# 2026-12-03: 새 이름 reserved-redo2-request.txt — 둘째 줄 옵션을 읽는 이 판에서만 처리 (옛 지킴이가 옵션 없이 집어 가 두 번 예약된 일 때문)
$rrq2 = Join-Path $ws 'reserved-redo2-request.txt'
if ((Test-Path $rrq2) -and -not (Get-ChildItem (Join-Path $ws 'run-locks') -Recurse -Filter 'running-*.lock' -ErrorAction SilentlyContinue | Where-Object { ((Get-Date) - $_.LastWriteTime).TotalMinutes -lt 20 })) { $rrq = $rrq2 }
if (Test-Path $rrq) {
  try {
    $rl = @(Get-Content $rrq -Encoding UTF8)
    $dates = (($rl | Select-Object -First 1) -replace '[^0-9,\-]', '')
    $opts = ($rl | Select-Object -Skip 1) -join ' '
    Remove-Item $rrq -Force
    . (Join-Path $PSScriptRoot 'lib-detach.ps1')
    $ps1 = Join-Path $PSScriptRoot 'reserved-redo.ps1'
    # 둘째 줄 (2026-12-03): 'delete' = 예약 글을 먼저 지움(없으면 사용자가 지운 것으로 보고 -SkipDelete), 'keep-images' = 그림 그대로
    $a = @('-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$ps1`"", '-Dates', $dates)
    if ($opts -notmatch 'delete') { $a += '-SkipDelete' }
    if ($opts -match 'keep-images') { $a += '-KeepImages' }
    Start-Detached powershell.exe -ArgumentList $a
  } catch { }
}
# 2026-12-03 사용자 "연예 블로그 남은 3편도 다시 예약해줘": ent-redo-request.txt (첫 줄 = 날짜, 다음 줄들 = 슬러그) → 연예 블로그 예약 글 지우고 새 그림으로 다시 예약
$erq = Join-Path $ws 'ent-redo-request.txt'
if (Test-Path $erq) {
  try {
    $el = @(Get-Content $erq -Encoding UTF8 | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    Remove-Item $erq -Force
    $ed = ($el[0] -replace '[^0-9\-]', '')
    $es = (($el | Select-Object -Skip 1 | Where-Object { $_ -notmatch '원고\s*시각' } | ForEach-Object { $_ -replace '[^0-9A-Za-z\-]', '' } | Where-Object { $_ }) -join ',')
    git -C $repo pull -q --ff-only 2>$null
    . (Join-Path $PSScriptRoot 'lib-detach.ps1')
    $ea = @('-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $PSScriptRoot 'ent-redo.ps1')`"", '-Date', $ed, '-Slugs', $es)
    if ($el -match '원고\s*시각') { $ea += '-UseDraftTime' }  # 요청 파일에 '원고 시각' 줄이 있으면 원고 publish_at 시각으로
    Start-Detached powershell.exe -ArgumentList $ea
  } catch { }
}
# 2026-12-03 사용자 "철거 12/7 겹친 3편도 시각 옮겨줘": chulgeo-redo-request.txt (첫 줄 = 날짜, 다음 줄들 = 슬러그) → 철거 블로그 예약 글 지우고 빈 시각에 다시 예약
$crq = Join-Path $ws 'chulgeo-redo-request.txt'
if (Test-Path $crq) {
  try {
    $cl = @(Get-Content $crq -Encoding UTF8 | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    Remove-Item $crq -Force
    $cd = ($cl[0] -replace '[^0-9\-,]', '')
    $cs = (($cl | Select-Object -Skip 1 | ForEach-Object { $_ -replace '[^0-9A-Za-z\-]', '' } | Where-Object { $_ }) -join ',')
    git -C $repo pull -q --ff-only 2>$null
    . (Join-Path $PSScriptRoot 'lib-detach.ps1')
    Start-Detached powershell.exe -ArgumentList '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $PSScriptRoot 'chulgeo-redo.ps1')`"", '-Date', $cd, '-Slugs', $cs
  } catch { }
}
# 2026-11-14 사용자 "스레드도 예약발행이 가능해, 확인해 보고 20일까지 예약": threads-probe-request.txt → 스레드 웹 글쓰기 창의 '예약' 화면을 살펴보기만(올리지 않음) → Drive threads-web\<시각>
$tpq = Join-Path $ws 'threads-probe-request.txt'
if (Test-Path $tpq) {
  try {
    Remove-Item $tpq -Force
    git -C $repo pull -q --ff-only 2>$null
    $st = Get-Date -Format 'yyyy-MM-dd_HHmm'; $po = Join-Path $repo "dumps\threads-web\$st"
    . (Join-Path $PSScriptRoot 'lib-detach.ps1'); Start-AutoChromeIfDown   # 2026-12-03
    & node (Join-Path $repo 'scripts\threads\web-probe.mjs') --out $po 2>&1 | Out-File (Join-Path $repo "dumps\threads-web-$st.log") -Encoding utf8
    $pd = Join-Path $ws "threads-web\$st-$env:COMPUTERNAME"; New-Item -ItemType Directory -Force -Path $pd | Out-Null
    if (Test-Path $po) { Copy-Item (Join-Path $po '*') $pd -Force }; Copy-Item (Join-Path $repo "dumps\threads-web-$st.log") $pd -Force -ErrorAction SilentlyContinue
  } catch { }
}
# 2026-12-07 고장(성글벙글 12/11 글이 연예 블로그로 예약됨): wrong-blog-request.txt (첫 줄 = 날짜들, 쉼표) → 연예 블로그에서 그 글 지우고 성글벙글 크롬에 로그인 화면
$wbq = Join-Path $ws 'wrong-blog-request.txt'
if (Test-Path $wbq) {
  try {
    $wd = ((Get-Content $wbq -Encoding UTF8 | Select-Object -First 1) -replace '[^0-9,\-]', '')
    Remove-Item $wbq -Force
    git -C $repo pull -q --ff-only 2>$null
    . (Join-Path $PSScriptRoot 'lib-detach.ps1')
    Start-Detached powershell.exe -ArgumentList '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $PSScriptRoot 'wrong-blog-fix.ps1')`"", '-Dates', $wd
  } catch { }
}
# 2026-12-21 사용자 "네이버 로그인 했어, 통계 다시 읽어줘": stats-request.txt → 오늘 블로그 통계·누락·순위를 다시 읽어 Drive blog-stats 로 (이미 읽었으면 blog-stats.ps1 이 바로 끝남). 크롬을 쓰니 따로 띄운다
$stq = Join-Path $ws 'stats-request.txt'
if (Test-Path $stq) { try {
  Remove-Item $stq -Force
  git -C $repo pull -q --ff-only 2>$null
  . (Join-Path $PSScriptRoot 'lib-detach.ps1')
  Start-Detached powershell.exe -ArgumentList '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $PSScriptRoot 'blog-stats.ps1')`""
} catch { } }
# 2026-12-27 사용자 "철거 블로그 조회수가 너무 안 나온다": chulgeo-insight-request.txt → 철거 블로그 통계·키워드 검색량을 지금 읽어 Drive chulgeo-insight 로 (읽기만)
$ciq = Join-Path $ws 'chulgeo-insight-request.txt'
if (Test-Path $ciq) { try {
  Remove-Item $ciq -Force
  git -C $repo pull -q --ff-only 2>$null
  . (Join-Path $PSScriptRoot 'lib-detach.ps1')
  Start-Detached powershell.exe -ArgumentList '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $PSScriptRoot 'chulgeo-insight.ps1')`""
} catch { } }
# 2026-12-29 사용자 "철거블로그 다시 로그인해줄게 · 다시 켜줘 크롬": chrome-login-request.txt (첫 줄 = 포트) → 그 자동화용 크롬을 켜고 네이버 로그인 화면을 20분 열어 둔다
$clq = Join-Path $ws 'chrome-login-request.txt'
if (Test-Path $clq) {
  try {
    $cport = "$((Get-Content $clq -Encoding UTF8 | Select-Object -First 1) -replace '[^0-9]', '')"; if (-not $cport) { $cport = '9223' }
    Remove-Item $clq -Force
    git -C $repo pull -q --ff-only 2>$null
    . (Join-Path $PSScriptRoot 'lib-detach.ps1')
    Start-Detached powershell.exe -ArgumentList '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $PSScriptRoot 'chrome-login-open.ps1')`"", '-Port', $cport
  } catch { }
}
# 2026-12-29: chulgeo-reserve-request.txt (첫 줄 = 날짜들, 쉼표) → 철거만 바로 예약 (네이버·티스토리 줄을 기다리지 않는다. 먼저 돌던 철거 작업만 기다림)
$chq = Join-Path $ws 'chulgeo-reserve-request.txt'
if (Test-Path $chq) {
  try {
    $cd = ((Get-Content $chq -Encoding UTF8 | Select-Object -First 1) -replace '[^0-9,\-]', '')
    Remove-Item $chq -Force
    git -C $repo pull -q --ff-only 2>$null
    $cl = Join-Path $ws "run-logs\chulgeo-reserve-$(Get-Date -Format 'yyyy-MM-dd_HHmm').txt"
    . (Join-Path $PSScriptRoot 'lib-detach.ps1')
    Start-Detached powershell.exe -ArgumentList '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $PSScriptRoot 'reserve-chulgeo.ps1')`"", '-Dates', $cd, '-Log', "`"$cl`""
  } catch { }
}
# 2026-11-14 사용자 "20일까지 원고 모두 만들어서 예약발행": reserve-request.txt (첫 줄 = 날짜들, 쉼표) → 네이버·티스토리·철거를 그 날짜로 예약. 오래 걸려 따로 띄운다
$rsq = Join-Path $ws 'reserve-request.txt'
if (Test-Path $rsq) {
  try {
    $dates = ((Get-Content $rsq -Encoding UTF8 | Select-Object -First 1) -replace '[^0-9,\-]', '')
    Remove-Item $rsq -Force
    . (Join-Path $PSScriptRoot 'lib-detach.ps1')
    Start-Detached powershell.exe -ArgumentList '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $PSScriptRoot 'reserve-dates.ps1')`"", '-Dates', $dates
  } catch { }
}
# 2026-11-13 사용자 "맛집 올려줘라고 하면 바로": 클라우드가 맛집 원고를 main 에 넣으며 Drive matjip-request.txt 를 남긴다 → 최신 원고 받아 임시저장
$mjq = Join-Path $ws 'matjip-request.txt'
if (Test-Path $mjq) { try { & (Join-Path $PSScriptRoot 'matjip-watch.ps1') -Requested; if ($LASTEXITCODE -ne 9) { Remove-Item $mjq -Force -ErrorAction SilentlyContinue } } catch { } }
# 2026-11-26 사용자 "곰스는 앞으로 사용 안 할 거야, 기존 작업 모두 삭제" — goms-request.txt(심의 올려줘) 처리는 지웠다. 파일 이름·작업 이름은 그대로(다른 요청 지킴이라서).
Remove-Item $req -Force -ErrorAction SilentlyContinue
exit 0
