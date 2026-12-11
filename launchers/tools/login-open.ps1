# 블로그별 로그인 창 열기 (2026-12-11 사용자 — "3개의 다른 크롬으로 로그인했는데 막힌다" → "이런 일이 발생하지 않도록 막아줘").
#   Drive ClaudeWorkspace\login-request.txt (내용: 성글벙글 / 철거 / 연예 / 전부 — 여러 개 가능) → 2분 지킴이(goms-request.ps1)가 띄운다.
#   1) 그 블로그 전용 크롬(포트·프로필)을 켜고, 그 창에 '어느 블로그 전용 창인지' 표시 탭을 둔다 (Start-AutoChrome)
#   2) 그 창에만 로그인 화면을 앞으로 띄운다. 다른 계정이거나 '로그인 상태 유지' 없이 로그인돼 있으면 먼저 로그아웃.
#      로그인 화면의 '로그인 상태 유지' 칸을 미리 체크해 둔다.
#   3) 15분 동안 30초마다 확인 — 맞는 계정 + 로그인 상태 유지가 되면 알림(토스트), 다른 계정으로 로그인하면 바로 로그아웃하고 다시 띄운다.
#   4) 성글벙글이 정상이 되면 오늘 남은 글 '그날 다시 예약'(catchup-reserve)을 바로 띄운다 (21시 전에만 — catchup 규칙).
#   기록은 Drive run-logs\login-<시각>.txt.
param([string]$Which = '전부')
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Set-Location $repo
git pull -q --ff-only 2>$null
. (Join-Path $PSScriptRoot 'lib-drive.ps1')
. (Join-Path $PSScriptRoot 'lib-detach.ps1')
. (Join-Path $PSScriptRoot 'lib-accounts.ps1')
$drive = Find-MyDrive
$stamp = Get-Date -Format 'yyyy-MM-dd_HHmm'
$logf = if ($drive) { Join-Path $drive "ClaudeWorkspace\run-logs\login-$stamp.txt" } else { Join-Path $repo "dumps\login-$stamp.txt" }
New-Item -ItemType Directory -Force -Path (Split-Path $logf) | Out-Null
function Say($s) { "$(Get-Date -Format 'HH:mm:ss') $s" | Add-Content -Encoding UTF8 $logf }
function Toast($t, $m) { & (Join-Path $PSScriptRoot 'alert.ps1') -Title $t -Message $m }

$map = @{ 9222 = @('성글벙글', 'seonggeul-chrome'); 9223 = @('다와이철거', 'blog2-chrome'); 9224 = @('연예 블로그', 'blog3-chrome') }
$ports = @()
if ($Which -match '성글|네이버|9222|전부|all') { $ports += 9222 }
if ($Which -match '철거|9223|전부|all') { $ports += 9223 }
if ($Which -match '연예|9224|전부|all') { $ports += 9224 }
if (-not $ports.Count) { $ports = @(9222) }
Say "로그인 창 열기 — $(($ports | ForEach-Object { $map[$_][0] }) -join ', ')"

foreach ($p in $ports) {
  $up = $false; try { Invoke-RestMethod "http://localhost:$p/json/version" -TimeoutSec 3 | Out-Null; $up = $true } catch {}
  if (-not $up) { Start-AutoChrome -Port $p -UserDataDir (Join-Path $env:LOCALAPPDATA $map[$p][1]) -Repo $repo; Say "$($map[$p][0]) 크롬($p) 켬" }
}
# 사람이 부른 일이라 창을 앞으로 — 한 번에 한 창씩 (헷갈리지 않게 차례로)
$todo = [System.Collections.ArrayList]@($ports)
$until = (Get-Date).AddMinutes(15)
$opened = @{}
while ($todo.Count -and (Get-Date) -lt $until) {
  $p = $todo[0]
  $name = $map[$p][0]
  $r = Get-ChromeAccounts -Ports @($p) -Repo $repo
  $s = @($r.ports | Where-Object { $_.port -eq $p }) | Select-Object -First 1
  if ($s -and $s.ok) {
    Say "✅ $name 크롬($p): $(if ($s.id) { $s.id } else { $s.want }) · 로그인 상태 유지"
    Toast "$name 로그인 완료" "$name 전용 크롬에 $(if ($s.id) { $s.id } else { $s.want }) 계정으로 로그인됐어요. 이제 자동 예약이 이 창을 씁니다."
    $todo.RemoveAt(0)
    if ($p -eq 9222 -and (Get-Date).Hour -lt 21) {   # catchup 은 21시 뒤 오늘 글은 하지 않는다 (그 뒤는 Claude 가 reserve-request 로)
      Say '성글벙글 정상 → 오늘 남은 글 그날 다시 예약 시작'
      Start-Detached powershell.exe -ArgumentList '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$(Join-Path $PSScriptRoot 'catchup-reserve.ps1')`""
    }
    continue
  }
  $wrong = $s -and $s.login -and $s.id -and ($s.id -ne $s.want)
  if (-not $opened[$p] -or $wrong) {
    if ($wrong) { Say "⚠ $name 크롬($p): 다른 계정 $($s.id) — 로그아웃하고 다시 띄움"; Toast "$name - 다른 계정이에요" "$name 창에 $($s.id) 로 로그인했어요. 로그아웃했으니 $($s.want) 계정으로 다시 로그인해 주세요." }
    & node (Join-Path $repo 'scripts\chrome-accounts.mjs') --ports $p --open-login --front --quiet 2>&1 | Out-Null
    $opened[$p] = $true
    Say "$name 크롬($p): 로그인 화면을 앞으로 띄움 ($($s.want), '로그인 상태 유지' 체크해 둠)"
  } elseif ($s -and $s.login -and -not $s.keep) {
    Say "⚠ $name 크롬($p): '로그인 상태 유지' 없이 로그인 — 로그아웃하고 다시 띄움"
    Toast "$name - '로그인 상태 유지'를 체크해 주세요" "체크하지 않으면 크롬이 꺼질 때 로그인이 풀려요. 다시 띄운 로그인 화면에서 체크된 채로 로그인해 주세요."
    & node (Join-Path $repo 'scripts\chrome-accounts.mjs') --ports $p --open-login --front --quiet 2>&1 | Out-Null
  }
  Start-Sleep 30
}
foreach ($p in $todo) { Say "⏱ $($map[$p][0]) 크롬($p): 15분 안에 로그인이 확인되지 않음" }
if ($todo.Count) { Toast '로그인 확인 안 됨' "$(($todo | ForEach-Object { $map[$_][0] }) -join ', ') 로그인이 15분 안에 확인되지 않았어요. Claude 에게 다시 '로그인 창 열어줘'라고 말해 주세요." }
