# 쉬는 자동화용 크롬 끄기 (2026-12-03 사용자 "작업한 크롬들은 사용하고 꺼줘. 계속 켜져있네").
#   sleeper.ps1(5분마다)이 맨 앞에서 부른다. 크롬 9222(성글벙글)·9223(철거)·9224(연예)를 따로 본다.
#   아래가 8분 넘게 이어진 크롬만 정상 종료한다 (scripts\cdp-close.mjs — 로그인은 프로필에 남는다):
#     · 그 포트에 붙은 프로그램이 없음 · 성글벙글 작업이 돌지 않음 · 사람이 그 크롬 창을 쓰고 있지 않음
#   사용자가 평소 쓰는 크롬(다른 프로필)은 건드리지 않는다. 다음 작업은 크롬이 꺼져 있으면 스스로 켠다.
#   '로그인 상태 유지' 없이 로그인한 크롬은 끄지 않는다 (끄면 로그인이 풀림 — 2026-12-11, scripts\chrome-accounts.mjs 로 확인).
#   -DryRun 이면 끄지 않고 상태만 보여 준다. 멈추려면 dumps\keep-chrome.txt 를 만든다. 기록은 dumps\chrome-idle.log.
param([switch]$DryRun, [int]$IdleMinutes = 8)
$ErrorActionPreference = 'Stop'
try {
  $repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
  $dumps = Join-Path $repo 'dumps'
  New-Item -ItemType Directory -Force -Path $dumps | Out-Null
  if (Test-Path (Join-Path $dumps 'keep-chrome.txt')) { exit 0 }
  Add-Type @'
using System; using System.Runtime.InteropServices;
public static class SgFront {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public static uint Pid() { uint p; GetWindowThreadProcessId(GetForegroundWindow(), out p); return p; }
}
'@
  $procs = @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine })
  $shells = @($procs | Where-Object { $_.ProcessId -ne $PID -and $_.Name -match '^(powershell|pwsh|node|cmd|wscript|python)' -and $_.CommandLine -notmatch 'sleeper|close-idle-chrome|goms-request\.ps1' })
  # 연예(9224)는 연예·아침·다시 예약만 쓴다. 9222·9223 은 나머지 작업이 번갈아 쓰므로 하나라도 돌면 둘 다 둔다
  $common = 'auto-day|on-wake|catchup-reserve|two-blog-test|chrome-login|login-test|login-check|connect\.'
  $main = "$common|chulgeo-day|reserve-dates|draft-day|tistory|reserve-tomorrow|reserve-week|publish-naver|publish-|post-images|threads-|web-schedule|web-probe|matjip|category-|blog-|sc-request|health\.ps1|cleanup\.ps1|reserved-|usage-widget|claude-usage|coupang-links|brandconnect|homefeed|naver-"
  $jobs = @{ 9222 = $main; 9223 = $main; 9224 = "$common|[\\/]ent-|[\\/]ent[\\/]|localhost:9224" }
  $profiles = @{ 9222 = 'seonggeul-chrome'; 9223 = 'blog2-chrome'; 9224 = 'blog3-chrome' }
  $front = [SgFront]::Pid()
  foreach ($port in 9222, 9223, 9224) {
    $mark = Join-Path $dumps "chrome-idle-$port.txt"
    $c = $procs | Where-Object { $_.Name -eq 'chrome.exe' -and $_.CommandLine -notmatch '--type=' -and $_.CommandLine -match "--remote-debugging-port=$port\b" -and $_.CommandLine -match $profiles[$port] } | Select-Object -First 1
    $why = ''
    if (-not $c) { $why = '꺼져 있음' }
    elseif (@(Get-NetTCPConnection -RemotePort $port -State Established -ErrorAction SilentlyContinue | Where-Object { $_.OwningProcess -ne $PID }).Count) { $why = '붙은 프로그램 있음' }
    elseif (@($shells | Where-Object { $_.CommandLine -match $jobs[$port] }).Count) { $why = '작업 중' }
    elseif ($front -eq $c.ProcessId) { $why = '사람이 쓰는 중' }
    if ($why) { Remove-Item $mark -Force -ErrorAction SilentlyContinue; if ($DryRun) { "$port $why" }; continue }
    # 첫 확인 때 시각을 적고, 다음 확인에서 같은 크롬(PID)이 계속 쉬고 있으면 끈다
    $old = if (Test-Path $mark) { "$(Get-Content $mark -TotalCount 1)" } else { '' }
    $since = $null
    if ($old -match "^$($c.ProcessId)\|(\d+)$") { $since = [datetime][long]$Matches[1] }
    if ($DryRun) { "$port 쉬는 중" + $(if ($since) { " $([int]((Get-Date) - $since).TotalMinutes)분째" } else { '' }); continue }
    # 절전했다 깬 뒤(기록이 30분 넘음)는 처음부터 다시 센다 — 깨자마자 시작하는 작업과 부딪치지 않게
    $mins = if ($since) { ((Get-Date) - $since).TotalMinutes } else { -1 }
    if ($mins -lt 0 -or $mins -gt 30) { "$($c.ProcessId)|$((Get-Date).Ticks)" | Set-Content $mark; continue }
    if ($mins -lt $IdleMinutes) { continue }
    # '로그인 상태 유지' 없이 로그인한 크롬은 끄면 로그인이 풀린다 (2026-12-11 18:47 — 성글벙글 10편 실패) → 끄지 않고 둔다. 같은 크롬(PID)은 한 번만 본다
    $keepMark = Join-Path $dumps "chrome-keep-$port.txt"
    if ((Test-Path $keepMark) -and "$(Get-Content $keepMark -TotalCount 1)" -eq "$($c.ProcessId)") { continue }
    $accJson = Join-Path $dumps "chrome-accounts-idle-$port.json"
    & node (Join-Path $repo 'scripts\chrome-accounts.mjs') --ports $port --json $accJson --quiet 2>&1 | Out-Null
    $acc = $null; try { $acc = (Get-Content $accJson -Raw -Encoding UTF8 | ConvertFrom-Json).ports | Where-Object { $_.port -eq $port } | Select-Object -First 1 } catch {}
    Remove-Item $accJson -Force -ErrorAction SilentlyContinue
    if ($acc -and $acc.login -and -not $acc.keep) {
      "$($c.ProcessId)" | Set-Content $keepMark
      "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $port 크롬은 '로그인 상태 유지' 없이 로그인돼 있어 끄지 않음 (끄면 로그인이 풀림)" | Add-Content -Encoding UTF8 (Join-Path $dumps 'chrome-idle.log')
      Remove-Item $mark -Force -ErrorAction SilentlyContinue; continue
    }
    $r = @(& node (Join-Path $repo 'scripts\cdp-close.mjs') $port 2>&1 | ForEach-Object { "$_" }) -join ' '
    Remove-Item $mark -Force -ErrorAction SilentlyContinue
    "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $r" | Add-Content -Encoding UTF8 (Join-Path $dumps 'chrome-idle.log')
  }
} catch { if ($DryRun) { "오류: $($_.Exception.Message)" } }
exit 0
