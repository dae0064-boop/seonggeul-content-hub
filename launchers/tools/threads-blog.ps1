# 스레드 블로그 유입 글 한 편 올리기 — 작업 스케줄러 SeonggeulThreadsBlog 가 07:00·07:30·08:30·19:00·20:00·21:00·22:30 (+09:15·23:15 다시) 부른다 (2026-11-02 사용자 고정). 일상 글(daily-post) → 블로그 유입 글(blog-post) 순서.
#   언제 무엇을 올릴지는 content\threads\blog\<날짜>.md 의 '시각:' 이 정한다. 시각이 지난 글 중 블로그가 공개된 것 한 편 (scripts\threads\blog-post.mjs 가 모두 확인).
#   -Test 면 올리지 않고 보여 주기만 한다.
param([switch]$Test)
. (Join-Path $PSScriptRoot 'lib-boot.ps1'); Exit-IfJustBooted '스레드 일상·블로그 글'   # 2026-11-12 사용자: 껐다 켰을 때 뜨는 창 빼기
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Set-Location $repo
git fetch -q origin 2>$null
git checkout -q -- 'content/posts/*.json' 'content/tistory/*.json' 'content/tistory/*.html' 2>$null
git pull -q --ff-only 2>$null
. (Join-Path $PSScriptRoot 'lib-drive.ps1')
$drive = Find-MyDrive
if (-not $env:THREADS_ACCESS_TOKEN) { $env:THREADS_ACCESS_TOKEN = [Environment]::GetEnvironmentVariable('THREADS_ACCESS_TOKEN', 'User') }
$dir = if ($drive) { Join-Path $drive 'ClaudeWorkspace\run-logs\threads' } else { Join-Path $repo 'dumps' }
New-Item -ItemType Directory -Force -Path $dir | Out-Null
# 2026-12-03: 스레드 키가 없으면 자동화용 크롬(@___sd.eyo)의 스레드 '예약'으로 오늘~4일 뒤 글을 건다. 이미 건 글은 건너뛴다 (daily.md 🔥)
if (-not $env:THREADS_ACCESS_TOKEN) {
  if ((Test-Path 'content\threads\PAUSE-DAILY') -or -not $drive) { exit 0 }
  # 멈춤 날짜(content\threads\STOP-FROM)는 web-schedule.mjs 가 본다 — 그날부터는 걸 글이 없어 크롬도 켜지 않는다
  $days = (0..4 | ForEach-Object { (Get-Date).AddDays($_).ToString('yyyy-MM-dd') }) -join ','
  $webArgs = @('scripts\threads\web-schedule.mjs', '--daily', $days, '--marks', (Join-Path $drive 'ClaudeWorkspace\threads-scheduled'))
  if (-not (Test-Path 'content\threads\PAUSE-BLOG')) { $webArgs += @('--blog', $days) }
  # 새로 걸 글이 없으면 크롬을 켜지 않고 끝낸다 (2026-12-17 사용자 — 하루 12번 '이미 예약됨'만 보려고 크롬이 켜졌다). 코드 3 = 없음
  $chk = @(& node @webArgs --check 2>&1 | ForEach-Object { "$_" })
  if ($LASTEXITCODE -eq 3) {
    @("", "===== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') · $env:COMPUTERNAME · 스레드 웹 예약 · 새로 걸 글 없음 (크롬 안 켬)") + $chk | Add-Content -Encoding UTF8 (Join-Path $dir "$(Get-Date -Format 'yyyy-MM-dd').log")
    exit 0
  }
  . (Join-Path $PSScriptRoot 'lib-detach.ps1'); Start-AutoChromeIfDown   # 쉬는 크롬은 꺼 두므로 먼저 켠다 (2026-12-03)
  $webLog = @(& node @webArgs 2>&1 | ForEach-Object { "$_" })
  $webCode = $LASTEXITCODE
  @("", "===== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') · $env:COMPUTERNAME · 스레드 웹 예약 · 종료 코드 $webCode") + $webLog | Add-Content -Encoding UTF8 (Join-Path $dir "$(Get-Date -Format 'yyyy-MM-dd').log")
  exit $webCode
}
# 일상 글(07:00 러닝·응원, 19:00 하루 마무리 — 2026-11-02 사용자)을 먼저. 링크 없음, 시각에서 3시간 안에만
$dailyArgs = @('scripts\threads\daily-post.mjs')
if (-not $Test) { $dailyArgs += '--post' }
if ($drive) { $dailyArgs += @('--marks', (Join-Path $drive 'ClaudeWorkspace\threads-scheduled')) }   # 스레드 웹 예약해 둔 글은 건너뜀 (2026-11-14)
$dailyLog = @(& node @dailyArgs 2>&1 | ForEach-Object { "$_" })
$dailyCode = $LASTEXITCODE
$dailyLog | ForEach-Object { Write-Host $_ }
@("", "===== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') · $env:COMPUTERNAME · 일상 글 $(if ($Test) { '시험' } else { '올리기' }) · 종료 코드 $dailyCode") + $dailyLog |
  Add-Content -Encoding UTF8 (Join-Path $dir "$(Get-Date -Format 'yyyy-MM-dd').log")
# 시작을 먼저 적는다 — 중간에 멈춰도 '시작만 있고 끝이 없는' 기록이 남게 (2026-11-02 20시 기록 없이 사라짐)
"`n----- $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') · $env:COMPUTERNAME · 블로그 유입 글 시작" | Add-Content -Encoding UTF8 (Join-Path $dir "$(Get-Date -Format 'yyyy-MM-dd').log")
$nodeArgs = @('scripts\threads\blog-post.mjs', '--posted', (Join-Path $dir 'blog-posted.tsv'))
if (-not $Test) { $nodeArgs += '--post' }
# 한 줄씩 바로 화면에 보인다 (2026-11-02 — 멈춘 곳을 화면에서 알 수 없었다)
$log = @(& node @nodeArgs 2>&1 | ForEach-Object { Write-Host "$_"; "$_" })
$code = $LASTEXITCODE
@("", "===== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') · $env:COMPUTERNAME · 블로그 유입 글 $(if ($Test) { '시험' } else { '올리기' }) · 종료 코드 $code") + $log |
  Add-Content -Encoding UTF8 (Join-Path $dir "$(Get-Date -Format 'yyyy-MM-dd').log")
# 노출 확인(읽기만) — 3시간에 한 번 insights-<날짜>.txt 를 새로 쓴다 (2026-11-05 사용자 "스레드 노출이 전혀 안 된다")
if (-not $Test) {
  try {
    $ins = Join-Path $dir "insights-$(Get-Date -Format 'yyyy-MM-dd').txt"
    if (-not (Test-Path $ins) -or ((Get-Date) - (Get-Item $ins).LastWriteTime).TotalHours -ge 3) {
      & node 'scripts\threads\insights.mjs' --days 3 --out $ins 2>&1 | Out-Null
    }
  } catch { }
}
exit $code
