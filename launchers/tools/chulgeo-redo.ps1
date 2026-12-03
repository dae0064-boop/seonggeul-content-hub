# 다와이철거 블로그(breakandbuild) 예약 글 다시 하기 — 2026-12-03 사용자 "철거 12/7 겹친 3편도 시각 옮겨줘" (12/7 원고가 두 번에 나눠 예약돼 11·12·13시에 두 편씩 겹쳤다)
#   ent-redo.ps1 을 본떠 만듦. 그림은 지우지 않는다(그대로 다시 씀 — 비용 0). 시각은 chulgeo-day 가 그날 .done 시각을 피해 빈 자리로
#   Drive ClaudeWorkspace\chulgeo-redo-request.txt (첫 줄 = 날짜, 둘째 줄부터 슬러그) → 2분 지킴이(goms-request.ps1)가 이 파일을 띄운다.
#   1) 철거 블로그 크롬(9223) 글쓰기 화면 '예약 발행' 목록에서 그 슬러그 원고와 제목이 같은 예약 글만 지운다
#      (scripts/naver-reserved.mjs --delete — 한 편 먼저 지우고 목록을 다시 읽어 확인한 뒤 나머지)
#   2) 지운 글의 Drive run-locks\chulgeo\<슬러그>.done 을 지운다 (그림은 그대로)
#   3) chulgeo-day.ps1 -Date <날짜> 로 그날 빈 시각에 다시 예약한다
#   기록은 Drive run-logs\chulgeo-redo-*. 크롬은 끄지 않는다.
param([string]$Date = '', [string]$Slugs = '')
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Set-Location $repo
git checkout -q -- "content/chulgeo/posts/*.json" 2>$null
git pull -q --ff-only 2>$null
. (Join-Path $PSScriptRoot 'lib-drive.ps1')
. (Join-Path $PSScriptRoot 'lib-detach.ps1')
$drive = Find-MyDrive
$stamp = Get-Date -Format 'yyyy-MM-dd_HHmm'
$out = Join-Path $repo "dumps\chulgeo-redo-$stamp"
New-Item -ItemType Directory -Force -Path $out | Out-Null
$logf = Join-Path $out 'redo.log'
function Say($s) { $l = "$(Get-Date -Format 'HH:mm:ss') $s"; Write-Host $l; Add-Content -Path $logf -Value $l -Encoding UTF8 }
function Share { if ($drive) { $dest = Join-Path $drive "ClaudeWorkspace\run-logs\chulgeo-redo-$stamp-$env:COMPUTERNAME"; New-Item -ItemType Directory -Force -Path $dest | Out-Null; Copy-Item (Join-Path $out '*') $dest -Force -ErrorAction SilentlyContinue } }
$Port = 9223
$ChromeProfile = Join-Path $env:LOCALAPPDATA 'blog2-chrome'
function CdpUp { try { Invoke-RestMethod "http://localhost:$Port/json/version" -TimeoutSec 3 | Out-Null; $true } catch { $false } }
if (-not (CdpUp)) {
  $chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
  if (-not (Test-Path $chrome)) { $chrome = 'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe' }
  if (-not (Test-Path $chrome)) { $chrome = "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe" }
  Start-AutoChrome $chrome -Port $Port -UserDataDir $ChromeProfile
  for ($i = 0; $i -lt 25 -and -not (CdpUp); $i++) { Start-Sleep -Seconds 1 }
}
if (-not (CdpUp)) { Say '철거 블로그 크롬(9223)을 켜지 못해 멈춤'; Share; exit 1 }
Add-Type -Namespace SgChulgeoRedo -Name Awake -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
[SgChulgeoRedo.Awake]::SetThreadExecutionState([uint32]'0x80000001') | Out-Null
$want = @($Slugs -split ',' | Where-Object { $_ })
Say "철거 예약 글 다시 하기 — $Date · $($want -join ', ')"
# 지울 대상만 남긴 임시 원고 폴더 (naver-reserved 는 --dir 폴더의 그 날짜 원고 제목으로 찾는다)
$tmp = Join-Path $out 'posts'; New-Item -ItemType Directory -Force -Path $tmp | Out-Null
foreach ($s in $want) { $f = Join-Path $repo "content\chulgeo\posts\$s.md"; if (Test-Path $f) { Copy-Item $f $tmp } else { Say "원고 없음: $s" } }
& node scripts\naver-reserved.mjs breakandbuild --delete --dates $Date --dir $tmp --cdp "http://localhost:$Port" --out $out 2>&1 | ForEach-Object { Say $_ }
$tsv = Join-Path $out 'deleted.tsv'
$rows = @(); if (Test-Path $tsv) { $rows = @(Get-Content $tsv -Encoding UTF8 | Where-Object { $_ } | ForEach-Object { ($_ -split "`t")[1] }) }
if (-not $rows.Count) { Say '지운 예약 글이 없어 다시 예약하지 않아요 (redo.log·캡처 확인)'; Share; exit 0 }
foreach ($s in $rows) {
  if ($drive) { $dn = Join-Path $drive "ClaudeWorkspace\run-locks\chulgeo\$s.done"; if (Test-Path $dn) { Remove-Item $dn -Force -ErrorAction SilentlyContinue } }
}
Say "지운 예약 글 $($rows.Count)편 — .done 지움, 같은 그림으로 빈 시각에 다시 예약 시작"
Share
# 날짜를 쉼표로 여러 개 줄 수 있다 (2026-12-03 사용자 "12/4, 12/5 도 시각 옮겨줘") — 날짜마다 그날 빈 시각에 다시 예약
foreach ($d in @($Date -split ',' | Where-Object { $_ })) {
  Say "$d 다시 예약 (chulgeo-day -Date $d)"
  & (Join-Path $PSScriptRoot 'chulgeo-day.ps1') -Date $d 2>&1 | Select-Object -Last 25 | ForEach-Object { Say "  $_" }
}
$left = 0; foreach ($s in $rows) { if ($drive -and -not (Test-Path (Join-Path $drive "ClaudeWorkspace\run-locks\chulgeo\$s.done"))) { $left++ } }
Say "끝 — 다시 예약 $($rows.Count - $left)/$($rows.Count)편"
Share
