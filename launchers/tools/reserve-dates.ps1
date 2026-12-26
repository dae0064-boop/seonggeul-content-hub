# 날짜 지정 예약 — 2026-11-14 사용자 "20일까지 원고 모두 만들어서 예약발행 진행해줘".
#   클라우드가 Drive ClaudeWorkspace\reserve-request.txt (첫 줄 = 날짜들, 쉼표) 를 남기면 2분 지킴이(goms-request.ps1)가 띄운다.
#   최신 원고를 받고, 날짜마다 네이버(draft-day -Reserve) → 티스토리(tistory-day -Reserve -RetryDrafts) → 철거(chulgeo-day) 순서로 예약한다.
#   (2026-12-12 사용자 "동시에 진행되게") 철거는 reserve-chulgeo.ps1 이 9223 크롬으로 나란히 한다 — 이 루프는 네이버·티스토리만.
#   이미 예약된 글(.done)은 건너뛴다. 도는 동안 절전을 막는다. 기록은 Drive run-logs\reserve-dates-*. 크롬은 일이 끝나고 쉬면 close-idle-chrome.ps1 이 끈다 (2026-12-03).
#   -Fill (2026-12-26 — 네이버 예약은 100건까지): 매일 아침 reserve-fill.ps1 이 부른다. 네이버만, 예약 안 된 가장 이른 날짜부터 한도가 찰 때까지. 끝나면 auto-shutdown 을 부른다.
param([string]$Dates = '', [switch]$Fill)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Set-Location $repo
git checkout -q -- "content/posts/*.json" "content/tistory/*.json" "content/tistory/*.html" 2>$null
git checkout -q main 2>$null
git pull -q --ff-only 2>$null
. (Join-Path $PSScriptRoot 'lib-drive.ps1')
. (Join-Path $PSScriptRoot 'lib-detach.ps1')
$drive = Find-MyDrive
$stamp = Get-Date -Format 'yyyy-MM-dd_HHmm'
$out = Join-Path $repo "dumps\reserve-dates-$stamp"
New-Item -ItemType Directory -Force -Path $out | Out-Null
$logf = Join-Path $out 'reserve.log'
function Say($s) { $l = "$(Get-Date -Format 'HH:mm:ss') $s"; Write-Host $l; Add-Content -Path $logf -Value $l -Encoding UTF8 }
function Share { if ($drive) { $dest = Join-Path $drive "ClaudeWorkspace\run-logs\reserve-dates-$stamp-$env:COMPUTERNAME"; New-Item -ItemType Directory -Force -Path $dest | Out-Null; Copy-Item (Join-Path $out '*') $dest -Force } }
function CdpUp { try { Invoke-RestMethod http://localhost:9222/json/version -TimeoutSec 3 | Out-Null; $true } catch { $false } }
if (-not (CdpUp)) { Start-AutoChrome -Repo $repo; for ($i = 0; $i -lt 25 -and -not (CdpUp); $i++) { Start-Sleep -Seconds 1 } }
Add-Type -Namespace SgResv -Name Awake -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
[SgResv.Awake]::SetThreadExecutionState([uint32]'0x80000001') | Out-Null
# 아침 실행·다시 예약과 같은 크롬을 동시에 쓰지 않게 — 10:30 전이면 기다리고, 다른 발행 작업이 돌면 끝날 때까지 기다린다 (2026-11-14)
function Wait-Quiet {
  for ($k = 0; $k -lt 240; $k++) {
    $busy = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -match 'auto-day\.cmd|catchup-reserve\.ps1|draft-day\.ps1|tistory-day\.ps1|blog-stats|sc-request|matjip-draft' })
    $early = (Get-Date).TimeOfDay -lt [TimeSpan]'10:30:00' -and (Get-Date).TimeOfDay -gt [TimeSpan]'06:00:00'
    if (-not $busy.Count -and -not $early) { return }
    if ($k % 10 -eq 0) { Say "다른 작업이 돌거나 아침 시간이라 기다려요 ($($busy.Count)개)" }
    Start-Sleep -Seconds 60
  }
}
# 2026-11-23 고장: 날짜 지정 예약이 도는 중에 새 요청이 오면 두 번째 예약이 같이 돌아 철거 11/23 글 7편이 두 번씩 예약됐다.
#   먼저 시작한 reserve-dates 가 끝날 때까지 기다린다 (시작 시각이 더 이른 것만 기다려 서로 기다리는 일은 없다, 최대 3일 — 2026-12-26 1월 한 달치처럼 5시간을 넘는 예약과 겹치지 않게)
$me = Get-CimInstance Win32_Process -Filter "ProcessId=$PID" -ErrorAction SilentlyContinue
for ($k = 0; $k -lt 4320; $k++) {
  # (2026-11-29) bash 같은 다른 셸이 이 스크립트를 띄우면 그 셸의 명령줄에도 reserve-dates.ps1 이 들어 있어 자기 부모를 기다렸다 — PowerShell 만, 부모는 빼고 센다
  $older = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessId -ne $PID -and $_.Name -match '^(powershell|pwsh)' -and $_.ProcessId -ne $me.ParentProcessId -and $_.CommandLine -match 'reserve-dates\.ps1' -and $me -and $_.CreationDate -lt $me.CreationDate })
  if (-not $older.Count) { break }
  if ($k % 10 -eq 0) { Say "먼저 시작한 날짜 지정 예약이 끝나길 기다려요 ($($older.Count)개)" ; Share }
  Start-Sleep -Seconds 60
}
$list = @($Dates -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ -match '^\d{4}-\d{2}-\d{2}$' } | Sort-Object -Unique)
Say "날짜 지정 예약 시작 — $($list -join ', ') (코드 $(git rev-parse --short HEAD 2>$null))"
Share
# 철거는 따로 나란히 (9223 크롬) — 기록은 같은 reserve.log 에 [철거] 로
if (-not $Fill) { Start-Detached powershell.exe -ArgumentList '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $PSScriptRoot 'reserve-chulgeo.ps1')`"", '-Dates', ($list -join ','), '-Log', "`"$logf`""
Say "철거는 따로 나란히 시작" }
foreach ($d in $list) {
  Wait-Quiet
  Say "$d 네이버"
  & (Join-Path $PSScriptRoot 'draft-day.ps1') -Reserve -Date $d 2>&1 | Select-Object -Last 8 | ForEach-Object { Say "  $_" }
  $isFull = Select-String -Path (Join-Path $repo "dumps\day-$d.log") -Pattern '예약 한도 꽉 참' -Quiet
  if ($Fill) { Say "$d 끝$(if ($isFull) { ' — 네이버 예약 한도(100건)가 찼어요' })"; Share; if ($isFull) { break }; continue }
  Say "$d 티스토리"
  & (Join-Path $PSScriptRoot 'tistory-day.ps1') -Reserve -RetryDrafts -Date $d 2>&1 | Select-Object -Last 5 | ForEach-Object { Say "  $_" }
  if ($drive) {
    $lk = Join-Path $drive "ClaudeWorkspace\run-locks\$d"
    $nN = @(Get-ChildItem (Join-Path $repo "content\posts\$d-*.md")).Count; $nD = @(Get-ChildItem (Join-Path $repo "content\posts\$d-*.md") | Where-Object { Test-Path (Join-Path $lk "$($_.BaseName).done") }).Count
    $tN = @(Get-ChildItem (Join-Path $repo "content\tistory\$d-*.md") -ErrorAction SilentlyContinue).Count; $tD = @(Get-ChildItem (Join-Path $repo "content\tistory\$d-*.md") -ErrorAction SilentlyContinue | Where-Object { Test-Path (Join-Path $lk "tistory-$($_.BaseName).done") }).Count
    Say "$d 결과: 네이버 $nD/$nN · 티스토리 $tD/$tN (철거는 [철거] 줄)"
  }
  Share
}
Say '끝 — 남은 글은 그날 아침 실행·catchup 이 다시 해요'
Share
if ($Fill) { [SgResv.Awake]::SetThreadExecutionState([uint32]'0x80000000') | Out-Null; & (Join-Path $PSScriptRoot 'auto-shutdown.ps1') }
