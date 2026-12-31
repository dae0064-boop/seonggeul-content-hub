# 로그인용 크롬 창 열어 두기 (2026-12-29 사용자 "철거블로그 다시 로그인해줄게" → "다시 켜줘 크롬").
#   클라우드가 Drive ClaudeWorkspace\chrome-login-request.txt (첫 줄 = 포트 9222·9223·9224) 를 남기면 2분 지킴이(goms-request.ps1)가 띄운다.
#   그 포트의 자동화용 크롬을 화면에 크게 켜고(꺼져 있으면 켬) 네이버 로그인 화면을 연다. 60분 동안 이 작업이 떠 있어
#   close-idle-chrome.ps1 이 크롬을 끄지 않는다(작업 이름 'chrome-login' 이 '작업 중'으로 잡힘). 로그인되면 일찍 끝낸다.
#   비밀번호는 넣지 않는다 — 사람이 그 창에서 로그인한다. 기록은 Drive run-logs\chrome-login-<날짜>.txt.
#   -Auto (2026-12-29 사용자 "예약 안 되는 거 로그인할 수 있도록 켜 달라고"): 예약이 로그인 때문에 실패하면 draft-day·tistory-day·chulgeo-day·ent-day 가 부른다.
#     같은 창은 3시간에 한 번만. 로그인되면 내일부터 6일치 예약 요청(reserve-request.txt)을 남겨 저절로 이어서 예약한다.
#   -Site tistory 면 네이버 대신 티스토리(카카오) 로그인 화면을 연다.
param([int]$Port = 9223, [int]$Minutes = 60, [switch]$Auto, [string]$Site = 'naver')
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$profiles = @{ 9222 = 'seonggeul-chrome'; 9223 = 'blog2-chrome'; 9224 = 'blog3-chrome' }
if (-not $profiles.ContainsKey($Port)) { $Port = 9223 }
$prof = Join-Path $env:LOCALAPPDATA $profiles[$Port]
. (Join-Path $PSScriptRoot 'lib-drive.ps1')
$drive = Find-MyDrive
$logFile = if ($drive) { Join-Path $drive "ClaudeWorkspace\run-logs\chrome-login-$(Get-Date -Format 'yyyy-MM-dd').txt" } else { $null }
# '로그인 상태 유지' 가 꺼진 채 로그인했으면 크롬이 꺼질 때 로그인이 풀린다 → close-idle-chrome.ps1 이 그 크롬을 끄지 않게 표시를 남긴다 (2026-12-29)
function Mark-Keep([string]$chkText) {
  $kf = Join-Path $PSScriptRoot "..\..\dumps\keep-login-$Port.txt"
  if ($chkText -match '로그인돼 있음.*유지 꺼짐') { Get-Date -Format s | Set-Content $kf; Say '로그인 상태 유지가 꺼져 있어 이 크롬은 저절로 끄지 않음' }
  elseif ($chkText -match '유지 켜짐|로그인 필요') { Remove-Item $kf -Force -ErrorAction SilentlyContinue }
}
function Say($m) { $l = "$(Get-Date -Format 'HH:mm:ss') [$Port] $m"; Write-Host $l; if ($logFile) { Add-Content -Encoding UTF8 $logFile $l } }
$chrome = @('C:\Program Files\Google\Chrome\Application\chrome.exe', 'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe', "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
$login = if ($Site -eq 'tistory') { 'https://www.tistory.com/auth/login' } else { 'https://nid.naver.com/nidlogin.login?url=https%3A%2F%2Fblog.naver.com%2F' }
$loginUrl = if ($Site -eq 'tistory') { 'accounts\.kakao\.com|tistory\.com/auth' } else { 'nid\.naver\.com' }
$homeUrl = if ($Site -eq 'tistory') { 'tistory\.com' } else { 'naver\.com' }
if ($Auto) {
  $dumps = Join-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) 'dumps'
  $mark = Join-Path $dumps "login-open-$Port-$Site.txt"
  if ((Test-Path $mark) -and (Get-Item $mark).LastWriteTime.Date -eq (Get-Date).Date) { exit 0 }   # 2026-12-31 사용자 "새창좀 적당히": 3시간 → 하루 한 번
  # 알림 창과 합쳐 하루 한 개만 (2026-12-31 사용자 "하루 1번만해 나머지는 하지마")
  $pop = Join-Path $dumps ('popup-' + (Get-Date -Format 'yyyy-MM-dd') + '.txt')
  if (Test-Path $pop) { exit 0 }
  Get-Date -Format s | Set-Content $mark
}
$up = $false; try { Invoke-RestMethod "http://localhost:$Port/json/version" -TimeoutSec 3 | Out-Null; $up = $true } catch {}
. (Join-Path $PSScriptRoot 'lib-detach.ps1')
# 창을 띄우기 전에 뒤에서 조용히 확인한다 — 이미 로그인돼 있으면 아무 창도 띄우지 않는다 (2026-12-29 사용자 "계속 새창 띄우지 마")
if ($Site -ne 'tistory') {
  if (-not $up) { Start-AutoChrome $chrome -Port $Port -UserDataDir $prof }
  $chk = "$(& node (Join-Path $PSScriptRoot '..\..\scripts\cdp-login-check.mjs') $Port 2>&1 | Select-Object -Last 1)"; $cc = $LASTEXITCODE
  Say "조용히 확인: $chk"
  Mark-Keep $chk
  # 최근 철거 예약이 왜 안 됐는지도 같이 남긴다 (철거 기록은 끝날 때까지 Drive 에 안 올라온다)
  if ($Port -eq 9223) { Get-ChildItem (Join-Path $PSScriptRoot '..\..\dumps\day-*-chulgeo.log') -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 2 | ForEach-Object { $nm = $_.Name; Get-Content $_.FullName -Encoding UTF8 | Where-Object { "$_".Trim() } | Select-Object -Last 14 | ForEach-Object { Say "  [$nm] $_" } } }
  if ($cc -eq 0) { exit 0 }
  # 다른 아이디로 들어가 있으면 로그아웃한 다음 로그인 화면으로
  if ($cc -eq 4) { $login = 'https://nid.naver.com/nidlogin.logout?returl=https%3A%2F%2Fnid.naver.com%2Fnidlogin.login%3Furl%3Dhttps%253A%252F%252Fblog.naver.com%252F' }
  $up = $false; try { Invoke-RestMethod "http://localhost:$Port/json/version" -TimeoutSec 3 | Out-Null; $up = $true } catch {}
}
# 실제로 창을 띄울 때만 오늘 한 개 쓴 것으로 센다 (조용히 확인하고 끝난 날은 세지 않음)
if ($Auto) { Get-Date -Format s | Set-Content (Join-Path (Join-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) 'dumps') ('popup-' + (Get-Date -Format 'yyyy-MM-dd') + '.txt')) }
if ($up) {
  # 이미 켜져 있으면 같은 프로필로 새 창을 연다 (크롬이 그 창으로 넘겨줌)
  Start-Detached $chrome -ArgumentList "--remote-debugging-port=$Port", "--user-data-dir=$prof", '--restore-last-session', '--new-window', $login
  Say '크롬이 켜져 있어 로그인 창을 새로 엶'
} else {
  Start-Detached $chrome -ArgumentList "--remote-debugging-port=$Port", "--user-data-dir=$prof", '--no-first-run', '--restore-last-session', '--new-window', $login
  Say "크롬을 켜고 로그인 화면을 엶 ($Site)"
}
# 로그인되면(로그인 화면이 아닌 탭만 남으면 + 쿠키 화면 확인) 일찍 끝낸다. 아니면 $Minutes 분 기다린다
# --restore-last-session 없이 켜면 크롬이 지난 로그인(세션 쿠키)을 지운다 — 다른 사이트 로그인까지 풀렸다 (2026-12-29 고장)
$end = (Get-Date).AddMinutes($Minutes)
# 네이버는 로그인 쿠키가 새로 생겼는지로 본다 (처음 것과 다르면 로그인한 것)
function NidState { "$(& node (Join-Path $PSScriptRoot '..\..\scripts\cdp-login-state.mjs') $Port 2>&1 | Select-Object -Last 1)" }
Start-Sleep 6
$nid0 = if ($Site -ne 'tistory') { NidState } else { '' }
while ((Get-Date) -lt $end) {
  Start-Sleep 20
  try {
    $tabs = @(Invoke-RestMethod "http://localhost:$Port/json/list" -TimeoutSec 5 | Where-Object { $_.type -eq 'page' })
    $ok = $tabs.Count -and -not @($tabs | Where-Object { $_.url -match $loginUrl }).Count -and @($tabs | Where-Object { $_.url -match $homeUrl }).Count
    if (-not $ok -and $Site -ne 'tistory') { $n = NidState; if ($n -eq '없음') { $nid0 = $n }; $ok = $n -match '^[0-9a-f]{10}$' -and $n -ne $nid0 }
    if ($ok) { Say '로그인됨'
      # 로그인에 성공했으면 3시간 제한을 푼다 — 다시 풀렸을 때 창이 바로 뜨게 (2026-12-29 19:13 로그인 → 20:55 다시 풀렸는데 제한에 걸려 창이 안 떴다)
      Remove-Item (Join-Path $PSScriptRoot "..\..\dumps\login-open-$Port-$Site.txt") -Force -ErrorAction SilentlyContinue
      Start-Sleep 5
      if ($Site -ne 'tistory') { $c2 = "$(& node (Join-Path $PSScriptRoot '..\..\scripts\cdp-login-check.mjs') $Port 2>&1 | Select-Object -Last 1)"; Say "확인: $c2"; Mark-Keep $c2 }
      Say (@(& node (Join-Path $PSScriptRoot '..\..\scripts\cdp-minimize.mjs') $Port 2>&1 | ForEach-Object { "$_" }) -join ' ')
      # 로그인되면 남은 예약을 이어서 한다 — 앞으로 10일 중 예약 안 된 원고가 있는 날짜만 (2026-12-30: -Auto 가 아니어도, 6일 → 10일)
      if ($drive -and $Port -ne 9224) {
        $repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent; $ws = Join-Path $drive 'ClaudeWorkspace'
        $days = @(1..10 | ForEach-Object { (Get-Date).AddDays($_).ToString('yyyy-MM-dd') })
        if ($Port -eq 9223) { $rq = Join-Path $ws 'chulgeo-reserve-request.txt'; $left = @($days | Select-Object -First 7) }
        else {
          $rq = Join-Path $ws 'reserve-request.txt'
          $left = @($days | Where-Object { $d = $_; $lk = Join-Path $ws "run-locks\$d"
            @(Get-ChildItem (Join-Path $repo "content\posts\$d-*.md") -ErrorAction SilentlyContinue | Where-Object { -not (Test-Path (Join-Path $lk "$($_.BaseName).done")) }).Count -or
            @(Get-ChildItem (Join-Path $repo "content\tistory\$d-*.md") -ErrorAction SilentlyContinue | Where-Object { -not (Test-Path (Join-Path $lk "tistory-$($_.BaseName).done")) }).Count })
        }
        if ($left.Count -and -not (Test-Path $rq)) { @(($left -join ','), "로그인 뒤 저절로 ($Port $Site)") | Set-Content -Encoding UTF8 $rq; Say "남은 예약을 이어서 하도록 요청을 남김: $($left -join ', ')" }
      }
      break }
  } catch {}
}
if ((Get-Date) -ge $end) { Say "$Minutes 분이 지나 기다리기를 끝냄 (창은 그대로, 3분 쉬면 저절로 꺼짐)" }
exit 0
