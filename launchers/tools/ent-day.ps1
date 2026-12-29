# 연예 이슈 블로그 (skwon_, 2026-12-01 사용자 — "하루 5편, 예약까지 자동") — 원고 그림 만들기 → 연예 블로그 전용 크롬(9224)으로 예약발행.
# 성글벙글(9222)·철거(9223)와 다른 네이버 계정이라 크롬도 따로 쓴다: 포트 9224, 프로필 %LOCALAPPDATA%\blog3-chrome
# 규칙 정본: content\ent\README.md · 원고는 아침 클라우드 작업(routines\ent-daily.md)이 그날 쓴다.
#
#   powershell -ExecutionPolicy Bypass -File launchers\tools\ent-day.ps1           (SeonggeulEntWatch 켤 때·30분마다 · auto-day.cmd · catchup-reserve.ps1 가 부른다)
#   -DraftOnly                       예약 대신 임시저장만
#   -Only <슬러그> -DraftOnly -Force  그 원고 하나만 임시저장 (날짜와 상관없이)
#
# - 로그인 전(프로필 폴더 없음)이면 조용히 건너뛴다.
# - 오늘까지 날짜의 원고 중 처리 표시(.done)가 없는 것을 오래된 것부터 하루 5편까지 한다.
# - 처리 표시: Drive ClaudeWorkspace\run-locks\ent\<슬러그>.done
# - 예약 시각: 원고 publish_at 이 30분 넘게 남았으면 그 시각, 아니면 오늘 남은 자리(11:30·14:00·17:00·19:30·21:30) → 없으면 22:50 전 10분 단위 빈자리.
param([switch]$DraftOnly, [switch]$NoShare, [string]$Only = '', [switch]$Force)
$StartDate = '2026-12-02'
$started = Get-Date
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Set-Location (Join-Path $PSScriptRoot '..\..')
New-Item -ItemType Directory -Force -Path dumps | Out-Null
# 원고는 아침 클라우드 작업이 main 에 합친다 — 받아 온다 (다시 예약 실행은 git pull 을 하지 않으므로 여기서)
git fetch -q origin 2>$null
git checkout -q -- 'content/ent/posts/*.json' 2>$null
git pull -q --ff-only 2>$null
$Date = Get-Date -Format 'yyyy-MM-dd'
$log = "dumps\day-$Date-ent.log"
"=== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') 연예 블로그 시작" | Out-File $log -Append -Encoding utf8
function Say($s, $c = 'Gray') { Write-Host $s -ForegroundColor $c; $s | Out-File $log -Append -Encoding utf8 }
if (-not $Force -and $Date -lt $StartDate) { Say "연예 블로그: $StartDate 부터 시작해요. 오늘은 건너뜁니다." 'Yellow'; exit 0 }
function Run($argsList) {
  & node @argsList 2>&1 | ForEach-Object { $l = $_.ToString(); Write-Host $l; $l | Out-File $log -Append -Encoding utf8 }
  return $LASTEXITCODE
}

$Port = 9224
$ChromeProfile = Join-Path $env:LOCALAPPDATA 'blog3-chrome'
if (-not (Test-Path $ChromeProfile)) { Say '연예 블로그: 이 PC 에는 연예 블로그(skwon_) 로그인이 아직 없어요. 건너뜁니다.' 'Yellow'; exit 0 }

# ---- 처리 표시 (두 PC·두 실행 겹침 막기)
. (Join-Path $PSScriptRoot 'lib-drive.ps1')
$me = $env:COMPUTERNAME
$drive = Find-MyDrive
$lockDir = if ($drive) { Join-Path $drive 'ClaudeWorkspace\run-locks\ent' } else { Join-Path (Get-Location) 'dumps\run-locks\ent' }
New-Item -ItemType Directory -Force -Path $lockDir | Out-Null
$running = Join-Path $lockDir "running-$me.lock"
$busy = Get-ChildItem $lockDir -Filter 'running-*.lock' -ErrorAction SilentlyContinue | Where-Object { ((Get-Date) - $_.LastWriteTime).TotalHours -lt 2 } | Select-Object -First 1
if ($busy -and -not $Force) { Say "연예 블로그: 다른 실행($($busy.BaseName -replace '^running-',''))이 진행 중이에요. 쉽니다." 'Yellow'; exit 0 }
"$me $(Get-Date -Format s)" | Out-File $running -Encoding utf8
function Release { Remove-Item $running -ErrorAction SilentlyContinue }

# ---- 할 원고: 날짜 <= 오늘, .done 없음, 오래된 것부터 5편
$posts = @(Get-ChildItem 'content\ent\posts\*.json' -ErrorAction SilentlyContinue |
  Where-Object { ($(if ($Only) { $_.BaseName -eq $Only } else { $_.BaseName.Substring(0, 10) -le $Date })) -and -not (Test-Path (Join-Path $lockDir "$($_.BaseName).done")) } |
  Sort-Object @{ Expression = { (Get-Content $_.FullName -Raw -Encoding UTF8 | ConvertFrom-Json).publishAt } }, Name |
  Select-Object -First 5)
if (-not $posts.Count) { Say '연예 블로그: 올릴 원고가 없어요 (모두 처리했거나 원고가 아직 없음).' 'Green'; Release; exit 0 }
Say "연예 블로그 원고 $($posts.Count)편: $(($posts | ForEach-Object { $_.BaseName }) -join ', ')" 'Cyan'

# ---- 1) 그림 (low). 이미 만든 그림은 건너뛴다
foreach ($p in $posts) {
  $plan = "content\ent\image-plans\$($p.BaseName).json"
  if (-not (Test-Path $plan)) { Say "  그림 계획서 없음: $($p.BaseName)" 'Yellow'; continue }
  Say "`n[그림] $($p.BaseName)" 'Cyan'
  $null = Run @('scripts/post-images.mjs', $plan)
}

# ---- 2) 연예 블로그 전용 크롬
function CdpUp { try { Invoke-RestMethod "http://localhost:$Port/json/version" -TimeoutSec 3 | Out-Null; $true } catch { $false } }
if (-not (CdpUp)) {
  $chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
  if (-not (Test-Path $chrome)) { $chrome = 'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe' }
  if (-not (Test-Path $chrome)) { $chrome = "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe" }
  . (Join-Path $PSScriptRoot 'lib-detach.ps1'); Start-AutoChrome $chrome -Port $Port -UserDataDir $ChromeProfile
  for ($i = 0; $i -lt 20 -and -not (CdpUp); $i++) { Start-Sleep -Seconds 1 }
}
. (Join-Path $PSScriptRoot 'lib-detach.ps1')
if (-not (Confirm-AutoChrome -Port $Port -UserDataDir $ChromeProfile)) {
  Say '연예 블로그: 연예 블로그용 크롬을 켜지 못했어요.' 'Red'
  & (Join-Path $PSScriptRoot 'alert.ps1') -Title '연예 블로그 - 예약 안 됨' -Message "연예 블로그용 크롬(9224)을 켜지 못했어요.`n Claude 에게 '연예 블로그 로그인 창 켜줘'라고 말해 주세요."
  Release; exit 1
}

# ---- 3) 예약 시각 고르기 + 발행
$slots = @('11:30', '14:00', '17:00', '19:30', '21:30') | ForEach-Object { [datetime]::ParseExact("$Date $_", 'yyyy-MM-dd HH:mm', $null) }
$taken = New-Object System.Collections.ArrayList
# 2026-12-03 — 다시 예약(ent-redo) 때 이미 예약된 오늘 다른 글의 시각을 몰라 크래시2 가 박정수 글과 같은 17:00 에 걸렸다.
# 오늘 처리 표시(.done)에 적힌 예약 시각을 먼저 '쓴 자리'로 넣는다 (이번에 할 원고의 .done 은 이미 없다)
Get-ChildItem $lockDir -Filter "$Date-*.done" -ErrorAction SilentlyContinue | ForEach-Object {
  $m = [regex]::Match((Get-Content $_.FullName -Raw -Encoding UTF8), '예약발행 (\d{4}-\d{2}-\d{2} \d{2}:\d{2})')
  if ($m.Success) { try { [void]$taken.Add([datetime]::ParseExact($m.Groups[1].Value, 'yyyy-MM-dd HH:mm', $null)) } catch {} }
}
# ent-redo 가 지우기 전 예약 목록에서 읽은 원래 시각 (dumps\ent-want.tsv: 슬러그<TAB>YYYY-MM-DD HH:mm) — 비어 있으면 그 시각을 먼저
$wantFile = Join-Path (Get-Location) 'dumps\ent-want.tsv'
$wantOf = @{}; if (Test-Path $wantFile) { Get-Content $wantFile -Encoding UTF8 | ForEach-Object { $c = $_ -split "`t"; if ($c.Count -ge 2) { $wantOf[$c[0]] = $c[1] } } }
function Free($t) { -not ($taken | Where-Object { [math]::Abs(($t - $_).TotalMinutes) -lt 30 }) }
function PickSlot($want) {
  $earliest = (Get-Date).AddMinutes(30)
  if ($want -and $want -ge $earliest -and $want.ToString('yyyy-MM-dd') -eq $Date -and (Free $want)) { return $want }
  foreach ($t in $slots) { if ($t -ge $earliest -and (Free $t)) { return $t } }
  $t = $earliest.Date.AddHours($earliest.Hour).AddMinutes([math]::Ceiling($earliest.Minute / 10) * 10)
  $last = $earliest.Date.AddHours(22).AddMinutes(50)
  while ($t -le $last) { if (Free $t) { return $t }; $t = $t.AddMinutes(10) }
  return $null
}
$result = @()
foreach ($p in $posts) {
  $slug = $p.BaseName
  Say "`n[연예 블로그] $slug" 'Cyan'
  $base = @('scripts/publish-naver.mjs', '--post', $p.FullName, '--images', "content\images\$slug", '--color', '--cdp', "http://localhost:$Port", '--no-related', '--no-source-link', '--dump')
  if ($DraftOnly) { $code = Run ($base + @('--save-draft')); $msg = if ($code -eq 0) { '임시저장' } else { '실패' } }
  else {
    $want = $null
    try { $want = [datetime]::ParseExact((Get-Content $p.FullName -Raw -Encoding UTF8 | ConvertFrom-Json).publishAt, 'yyyy-MM-dd HH:mm', $null) } catch {}
    $slot = $null
    # 원고 publish_at 이 비어 있으면 그 시각이 먼저 (시각을 바꾸려고 원고를 고친 경우), 아니면 다시 예약 전 원래 시각, 그다음 빈자리
    $early = (Get-Date).AddMinutes(30)
    if ($want -and $want -ge $early -and $want.ToString('yyyy-MM-dd') -eq $Date -and (Free $want)) { $slot = $want }
    if (-not $slot -and $wantOf.ContainsKey($slug)) { try { $w0 = [datetime]::ParseExact($wantOf[$slug], 'yyyy-MM-dd HH:mm', $null); if ($w0 -ge (Get-Date).AddMinutes(30) -and $w0.ToString('yyyy-MM-dd') -eq $Date -and (Free $w0)) { $slot = $w0 } } catch {} }
    if (-not $slot) { $slot = PickSlot $want }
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

Say "`n==================== 연예 블로그 결과 ====================" 'Cyan'
$result | Format-Table -AutoSize | Out-String | ForEach-Object { Say $_ }
$bad = @($result | Where-Object { $_.결과 -notlike '예약발행*' })
if ($bad.Count -and -not $DraftOnly) {
  $needLogin = [bool](Get-Content $log -Tail 80 -Encoding UTF8 | Select-String -Pattern '로그인 페이지로 이동|다른 블로그 글쓰기 화면' -Quiet)
  # 로그인이 풀린 것이면 로그인 창을 저절로 띄운다 (3시간에 한 번, 로그인하면 예약도 이어서 — 2026-12-29 사용자)
  if ($needLogin) { . (Join-Path $PSScriptRoot 'lib-detach.ps1'); Start-Detached powershell.exe -ArgumentList '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $PSScriptRoot 'chrome-login-open.ps1')`"", '-Port', '9224', '-Site', 'naver', '-Auto' }
  $why = if ($needLogin) { "연예 블로그(skwon_) 네이버 로그인이 풀렸어요.`n 지금 뜨는 크롬 창에서 로그인만 해 주세요." } else { '다음 실행(13·16·19·22시 다시 예약)이 남은 글을 다시 올려요.' }
  & (Join-Path $PSScriptRoot 'alert.ps1') -Title '연예 블로그 - 예약 안 된 글 있음' -Message "연예 블로그 글 $($bad.Count)편이 예약되지 않았어요.`n`n$why"
}
if (-not $NoShare) { & (Join-Path $PSScriptRoot 'share-run.ps1') -Date $Date -Since $started }
Release
