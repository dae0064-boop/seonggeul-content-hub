# 다와이철거 홍보 블로그 (2026-10-26) — 원고 그림 만들기 → 철거 블로그 전용 크롬(9223)으로 예약발행.
# 성글벙글과 다른 네이버 계정(breakandbuild)이라 크롬도 따로 쓴다: 포트 9223, 프로필 %LOCALAPPDATA%\blog2-chrome
# (2026-11-09 사용자 — two-blog-test.cmd 로 로그인·1→2→1 이어서 작업 확인, 예전 chulgeo-chrome 프로필은 로그인한 적 없음).
# 규칙 정본: content\chulgeo\README.md
#
#   powershell -ExecutionPolicy Bypass -File launchers\tools\chulgeo-day.ps1          (auto-day.cmd 가 부른다)
#   -DraftOnly   예약 대신 임시저장만
#   -Only <슬러그> -DraftOnly -Force   그 원고 하나만 임시저장 (launchers\chulgeo-draft.cmd — 날짜와 상관없이)
#   -Date YYYY-MM-DD   그 날짜 원고만 그날 시각으로 미리 예약 (2026-11-11 사용자 — reserve-week.cmd 가 7일치를 부른다. 7일 안만)
#
# - 로그인 전(프로필 폴더 없음)이면 조용히 건너뛴다. launchers\two-blog-test.cmd 로 처음 한 번 로그인한다.
# - 오늘까지 날짜의 원고 중 아직 처리 표시(.done)가 없는 것을 오래된 것부터 하루 10편까지 한다 (2026-11-11~, 그 전 5편)
#   (PC 가 안 켜진 날 원고는 다음 날 먼저 나간다).
# - 처리 표시: Drive ClaudeWorkspace\run-locks\chulgeo\<슬러그>.done (두 PC 가 같은 글을 두 번 올리지 않게)
# - 예약 시각: 오늘 11:00~20:00 매시 정각(10자리) 중 지금부터 30분 넘게 남은 빈 자리. 없으면 22:30 전까지 10분 단위로.
param([switch]$DraftOnly, [switch]$NoShare, [string]$Only = '', [switch]$Force, [string]$Date = '')
# 2026-11-09 사용자: "철거 원고 11월 11일 오전부터 진행" — 그 전 아침 실행은 건너뛴다 (-Force 는 손으로 돌릴 때만)
$StartDate = '2026-11-11'
$started = Get-Date
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Set-Location (Join-Path $PSScriptRoot '..\..')
New-Item -ItemType Directory -Force -Path dumps | Out-Null
$Today = Get-Date -Format 'yyyy-MM-dd'
$Ahead = [bool]$Date -and $Date -gt $Today   # 앞날 미리 예약: 그 날짜 원고만, 밀린 원고는 섞지 않는다
if (-not $Date) { $Date = $Today }
$log = "dumps\day-$Date-chulgeo.log"
"=== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') 다와이철거 시작" | Out-File $log -Append -Encoding utf8
function Say($s, $c = 'Gray') { Write-Host $s -ForegroundColor $c; $s | Out-File $log -Append -Encoding utf8 }
if (-not $Force -and $Date -lt $StartDate) { Say "다와이철거: $StartDate 아침부터 시작해요 (사용자 지시). 오늘은 건너뜁니다." 'Yellow'; exit 0 }
function Run($argsList) {
  & node @argsList 2>&1 | ForEach-Object { $l = $_.ToString(); Write-Host $l; $l | Out-File $log -Append -Encoding utf8 }
  return $LASTEXITCODE
}

$Port = 9223
$ChromeProfile = Join-Path $env:LOCALAPPDATA 'blog2-chrome'
if (-not (Test-Path $ChromeProfile)) {
  Say '다와이철거: 이 PC 에는 철거 블로그 로그인이 아직 없어요 (launchers\two-blog-test.cmd 를 처음 한 번 실행). 건너뜁니다.' 'Yellow'
  exit 0
}

# ---- 처리 표시 (두 PC 겹침 막기)
. (Join-Path $PSScriptRoot 'lib-drive.ps1')
$me = $env:COMPUTERNAME
$drive = Find-MyDrive
$lockDir = if ($drive) { Join-Path $drive 'ClaudeWorkspace\run-locks\chulgeo' } else { Join-Path (Get-Location) 'dumps\run-locks\chulgeo' }
New-Item -ItemType Directory -Force -Path $lockDir | Out-Null
$running = Join-Path $lockDir "running-$me.lock"
$other = Get-ChildItem $lockDir -Filter 'running-*.lock' -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -ne "running-$me.lock" -and ((Get-Date) - $_.LastWriteTime).TotalHours -lt 2 } | Select-Object -First 1
# (2026-12-12) 같은 PC 에서 철거 작업이 두 개 겹치면 같은 글을 두 번 예약할 수 있다 — 먼저 돌던 것이 있으면 쉰다
$meP = Get-CimInstance Win32_Process -Filter "ProcessId=$PID" -ErrorAction SilentlyContinue
$twin = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessId -ne $PID -and $meP -and $_.ProcessId -ne $meP.ParentProcessId -and $_.Name -match '^(powershell|pwsh)' -and $_.CommandLine -match 'chulgeo-day\.ps1|reserve-chulgeo\.ps1' -and $_.CreationDate -lt $meP.CreationDate })
if ($twin.Count) { Say "다와이철거: 이 PC 에서 철거 작업이 이미 돌고 있어요. 이번은 쉽니다." 'Yellow'; exit 0 }
if ($other) { Say "다와이철거: 다른 PC($($other.BaseName -replace '^running-','')) 가 진행 중이에요. 이 PC 는 쉽니다." 'Yellow'; exit 0 }
"$me $(Get-Date -Format s)" | Out-File $running -Encoding utf8
function Release { Remove-Item $running -ErrorAction SilentlyContinue }

# ---- 오늘 할 원고: 날짜 <= 오늘, .done 없음, 오래된 것부터 10편 (2026-11-09 사용자 "11월 11일부터 철거·목수 블로그 10개")
$posts = @(Get-ChildItem 'content\chulgeo\posts\*.json' -ErrorAction SilentlyContinue |
  Where-Object { ($(if ($Only) { $_.BaseName -eq $Only } elseif ($Ahead) { $_.BaseName.Substring(0, 10) -eq $Date } else { $_.BaseName.Substring(0, 10) -le $Date })) -and -not (Test-Path (Join-Path $lockDir "$($_.BaseName).done")) } |
  Sort-Object @{ Expression = { (Get-Content $_.FullName -Raw -Encoding UTF8 | ConvertFrom-Json).publishAt } }, Name |
  Select-Object -First 10)
# 앞날에 그날 원고가 10편이 안 되면 밀린 원고(오늘까지 날짜, .done 없음)로 채운다 — 원고 없는 1/4~1/6 에 밀린 12/28~12/30 글을 미리 예약 (2026-12-30)
if ($Ahead -and -not $Only) {
  $own = @(Get-ChildItem "content\chulgeo\posts\$Date-*.json" -ErrorAction SilentlyContinue).Count
  if ($own -lt 10) {
    $back = @(Get-ChildItem 'content\chulgeo\posts\*.json' -ErrorAction SilentlyContinue |
      Where-Object { $_.BaseName.Substring(0, 10) -le $Today -and -not (Test-Path (Join-Path $lockDir "$($_.BaseName).done")) } |
      Sort-Object @{ Expression = { (Get-Content $_.FullName -Raw -Encoding UTF8 | ConvertFrom-Json).publishAt } }, Name | Select-Object -First (10 - $own))
    if ($back.Count) { Say "다와이철거: $Date 빈자리에 밀린 원고 $($back.Count)편을 넣어요" 'Cyan'; $posts = @($posts) + $back }
  }
}
# 그날 이미 예약된 편수를 빼고 하루 10편까지만 (2026-12-29 — 밀린 12/28·12/29 글이 미리 예약한 날과 겹쳐 하루 20편이 되지 않게. 밀린 글은 빈 날에 나간다)
$dayDone = @(Get-ChildItem $lockDir -Filter '*.done' -ErrorAction SilentlyContinue | Where-Object { (Get-Content $_.FullName -Raw -Encoding UTF8) -match "예약발행 $Date \d{2}:\d{2}" })
if (-not $Only) {
  $room = [math]::Max(0, 10 - $dayDone.Count)
  if ($posts.Count -gt $room) { Say "다와이철거: $Date 에 이미 $($dayDone.Count)편 예약돼 있어 $room 편만 더 해요 (하루 10편)" 'Yellow'; $posts = @($posts | Select-Object -First $room) }
}
if (-not $posts.Count) { Say '다와이철거: 오늘 올릴 원고가 없어요 (모두 처리했거나 원고가 아직 없음).' 'Green'; Release; exit 0 }
Say "다와이철거 원고 $($posts.Count)편: $(($posts | ForEach-Object { $_.BaseName }) -join ', ')" 'Cyan'

# ---- 1) 그림 (실사풍, low). 이미 만든 그림은 건너뛴다
foreach ($p in $posts) {
  $plan = "content\chulgeo\image-plans\$($p.BaseName).json"
  if (Test-Path "content\chulgeo\photos\$($p.BaseName)") { Say "  실제 작업 사진 글: $($p.BaseName) (그림 만들지 않음)" 'Cyan'; continue }
  if (-not (Test-Path $plan)) { Say "  그림 계획서 없음: $($p.BaseName)" 'Yellow'; continue }
  Say "`n[그림] $($p.BaseName)" 'Cyan'
  $null = Run @('scripts/post-images.mjs', $plan)
}

# ---- 2) 철거 블로그 전용 크롬
function CdpUp { try { Invoke-RestMethod "http://localhost:$Port/json/version" -TimeoutSec 3 | Out-Null; $true } catch { $false } }
if (-not (CdpUp)) {
  $chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
  if (-not (Test-Path $chrome)) { $chrome = 'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe' }
  . (Join-Path $PSScriptRoot 'lib-detach.ps1'); Start-AutoChrome $chrome -Port $Port -UserDataDir $ChromeProfile
  Start-Sleep 6
}
. (Join-Path $PSScriptRoot 'lib-detach.ps1')
if (-not (Confirm-AutoChrome -Port $Port -UserDataDir $ChromeProfile)) {
  Say '다와이철거: 철거 블로그용 크롬을 켜지 못했어요.' 'Red'
  & (Join-Path $PSScriptRoot 'alert.ps1') -Title '다와이철거 - 예약 안 됨' -Message "철거 블로그용 크롬을 켜지 못했어요.`n launchers 폴더의 two-blog-test.cmd 를 더블클릭한 뒤 다시 해 주세요."
  Release; exit 1
}

# ---- 3) 예약 시각 고르기 + 발행
$slots = @('11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00') | ForEach-Object { [datetime]::ParseExact("$Date $_", 'yyyy-MM-dd HH:mm', $null) }
$taken = New-Object System.Collections.ArrayList
# 2026-12-03 — 12/7 원고가 두 번에 나눠 예약되며(12/2 밤 3편, 12/3 낮 7편) 11·12·13시에 두 편씩 겹쳤다.
# 그날 이미 예약한 글의 처리 표시(.done)에 적힌 시각을 먼저 '쓴 자리'로 넣는다
$dayDone | ForEach-Object {
  $m = [regex]::Match((Get-Content $_.FullName -Raw -Encoding UTF8), '예약발행 (\d{4}-\d{2}-\d{2} \d{2}:\d{2})')
  if ($m.Success) { try { [void]$taken.Add([datetime]::ParseExact($m.Groups[1].Value, 'yyyy-MM-dd HH:mm', $null)) } catch {} }
}
function NextSlot {
  $earliest = (Get-Date).AddMinutes(30)
  foreach ($t in $slots) { if ($t -ge $earliest -and -not ($taken -contains $t)) { return $t } }
  # 정해진 자리가 모두 지났으면 다른 글과 30분 넘게 떨어진 10분 단위 자리 (22:30 전까지)
  $t = $earliest.Date.AddHours($earliest.Hour).AddMinutes([math]::Ceiling($earliest.Minute / 10) * 10)
  $last = $earliest.Date.AddHours(22).AddMinutes(30)
  while ($t -le $last) {
    $near = $taken | Where-Object { [math]::Abs(($t - $_).TotalMinutes) -lt 30 }
    if (-not $near) { return $t }
    $t = $t.AddMinutes(10)
  }
  return $null
}
$result = @()
foreach ($p in $posts) {
  $slug = $p.BaseName
  Say "`n[철거 블로그] $slug" 'Cyan'
  # 올리기 바로 전에 처리 표시를 다시 본다 — 그림 만드는 사이 다른 철거 작업이 같은 글을 예약했을 수 있다 (2026-12-30 1/3 글이 두 번 예약된 정황)
  if (-not $DraftOnly -and (Test-Path (Join-Path $lockDir "$slug.done"))) { Say '  그 사이 다른 작업이 이미 예약했어요 — 건너뜁니다' 'Yellow'; continue }
  $base = @('scripts/publish-naver.mjs', '--post', $p.FullName, '--images', $(if (Test-Path "content\chulgeo\photos\$slug") { "content\chulgeo\photos\$slug" } else { "content\images\$slug" }), '--color', '--cdp', "http://localhost:$Port", '--no-related', '--no-source-link', '--dump')
  if ($DraftOnly) { $code = Run ($base + @('--save-draft')); $msg = if ($code -eq 0) { '임시저장' } else { '실패' } }
  else {
    $slot = NextSlot
    if (-not $slot) { Say '  오늘 남은 예약 자리가 없어 내일로 넘깁니다' 'Yellow'; $result += [pscustomobject]@{ 글 = $slug; 결과 = '내일로' }; continue }
    $when = $slot.ToString('yyyy-MM-dd HH:mm')
    if (-not (CdpUp)) { Say '  자동화용 크롬이 꺼져 있어 다시 켭니다' 'Yellow'; [void](Confirm-AutoChrome -Port $Port -UserDataDir $ChromeProfile) }
    $code = Run ($base + @('--reserve', '--at', $when))
    $msg = if ($code -eq 0) { "예약발행 $when" } elseif ($code -eq 2) { '임시저장만 (예약 확인 실패)' } else { '실패 — 저장 안 함' }
    if ($code -eq 0) { [void]$taken.Add($slot) }
  }
  $result += [pscustomobject]@{ 글 = $slug; 결과 = $msg }
  if ($code -eq 0 -or $code -eq 2) { "$me $(Get-Date -Format 'yyyy-MM-dd HH:mm') $msg" | Out-File (Join-Path $lockDir "$slug.done") -Encoding utf8 }
  "$me $(Get-Date -Format s)" | Out-File $running -Encoding utf8
  if ($code -ne 0 -and $code -ne 2 -and $result.Count -eq 1 -and $posts.Count -gt 1) { Say '첫 글이 실패해서 나머지는 돌리지 않았어요.' 'Yellow'; break }
  Start-Sleep 3
}

Say "`n==================== 다와이철거 결과 ====================" 'Cyan'
$result | Format-Table -AutoSize | Out-String | ForEach-Object { Say $_ }
$bad = @($result | Where-Object { $_.결과 -notlike '예약발행*' })
if ($bad.Count -and -not $DraftOnly) {
  $needLogin = [bool](Get-Content $log -Tail 80 -Encoding UTF8 | Select-String -Pattern '로그인 페이지로 이동|다른 블로그 글쓰기 화면' -Quiet)
  # 로그인이 풀린 것이면 로그인 창을 저절로 띄운다 (3시간에 한 번, 로그인하면 예약도 이어서 — 2026-12-29 사용자)
  if ($needLogin) { . (Join-Path $PSScriptRoot 'lib-detach.ps1'); Start-Detached powershell.exe -ArgumentList '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $PSScriptRoot 'chrome-login-open.ps1')`"", '-Port', '9223', '-Site', 'naver', '-Auto' }
  $why = if ($needLogin) { "철거 블로그(breakandbuild) 네이버 로그인이 풀렸어요.`n 지금 뜨는 크롬 창에서 로그인만 해 주세요." } else { '내일 아침 실행이 남은 글을 먼저 다시 올려요.' }
  & (Join-Path $PSScriptRoot 'alert.ps1') -Title '다와이철거 - 예약 안 된 글 있음' -Message "철거 블로그 글 $($bad.Count)편이 예약되지 않았어요.`n`n$why"
}
if (-not $NoShare) { & (Join-Path $PSScriptRoot 'share-run.ps1') -Date $Date -Since $started }
Release
