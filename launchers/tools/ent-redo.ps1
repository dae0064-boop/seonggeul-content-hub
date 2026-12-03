# 연예 블로그(skwon_) 예약 글 다시 하기 — 2026-12-03 사용자 "남은 3편도 다시 예약해줘" (대표사진이 단색 바탕으로 예약됐다)
#   Drive ClaudeWorkspace\ent-redo-request.txt (첫 줄 = 날짜, 둘째 줄부터 슬러그) → 2분 지킴이(goms-request.ps1)가 이 파일을 띄운다.
#   1) 연예 블로그 크롬(9224) 글쓰기 화면 '예약 발행' 목록에서 그 슬러그 원고와 제목이 같은 예약 글만 지운다
#      (scripts/naver-reserved.mjs --delete — 한 편 먼저 지우고 목록을 다시 읽어 확인한 뒤 나머지)
#   2) 지운 글의 그림(content\images\<슬러그>)과 Drive run-locks\ent\<슬러그>.done 을 지운다
#   3) ent-day.ps1 로 새 그림(방송사 공식 사진)을 만들어 다시 예약한다
#   기록은 Drive run-logs\ent-redo-*. 크롬은 끄지 않는다.
param([string]$Date = '', [string]$Slugs = '', [switch]$UseDraftTime)
# -UseDraftTime: 원래 예약 시각을 이어받지 않고 원고 publish_at 시각으로 (2026-12-03 사용자 "윤다훈도 원래대로 21:30 으로" — 시각을 바꾸려고 다시 예약할 때)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Set-Location $repo
git checkout -q -- "content/ent/posts/*.json" 2>$null
git pull -q --ff-only 2>$null
. (Join-Path $PSScriptRoot 'lib-drive.ps1')
. (Join-Path $PSScriptRoot 'lib-detach.ps1')
$drive = Find-MyDrive
$stamp = Get-Date -Format 'yyyy-MM-dd_HHmm'
$out = Join-Path $repo "dumps\ent-redo-$stamp"
New-Item -ItemType Directory -Force -Path $out | Out-Null
$logf = Join-Path $out 'redo.log'
function Say($s) { $l = "$(Get-Date -Format 'HH:mm:ss') $s"; Write-Host $l; Add-Content -Path $logf -Value $l -Encoding UTF8 }
function Share { if ($drive) { $dest = Join-Path $drive "ClaudeWorkspace\run-logs\ent-redo-$stamp-$env:COMPUTERNAME"; New-Item -ItemType Directory -Force -Path $dest | Out-Null; Copy-Item (Join-Path $out '*') $dest -Force -ErrorAction SilentlyContinue } }
$Port = 9224
$ChromeProfile = Join-Path $env:LOCALAPPDATA 'blog3-chrome'
function CdpUp { try { Invoke-RestMethod "http://localhost:$Port/json/version" -TimeoutSec 3 | Out-Null; $true } catch { $false } }
if (-not (CdpUp)) {
  $chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
  if (-not (Test-Path $chrome)) { $chrome = 'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe' }
  if (-not (Test-Path $chrome)) { $chrome = "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe" }
  Start-AutoChrome $chrome -Port $Port -UserDataDir $ChromeProfile
  for ($i = 0; $i -lt 25 -and -not (CdpUp); $i++) { Start-Sleep -Seconds 1 }
}
if (-not (CdpUp)) { Say '연예 블로그 크롬(9224)을 켜지 못해 멈춤'; Share; exit 1 }
Add-Type -Namespace SgEntRedo -Name Awake -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
[SgEntRedo.Awake]::SetThreadExecutionState([uint32]'0x80000001') | Out-Null
$want = @($Slugs -split ',' | Where-Object { $_ })
Say "연예 예약 글 다시 하기 — $Date · $($want -join ', ')"
# 지울 대상만 남긴 임시 원고 폴더 (naver-reserved 는 --dir 폴더의 그 날짜 원고 제목으로 찾는다)
$tmp = Join-Path $out 'posts'; New-Item -ItemType Directory -Force -Path $tmp | Out-Null
foreach ($s in $want) { $f = Join-Path $repo "content\ent\posts\$s.md"; if (Test-Path $f) { Copy-Item $f $tmp } else { Say "원고 없음: $s" } }
& node scripts\naver-reserved.mjs skwon_ --delete --dates $Date --dir $tmp --cdp "http://localhost:$Port" --out $out 2>&1 | ForEach-Object { Say $_ }
# 지우기 전 예약 목록의 원래 시각을 남겨 같은 시각으로 다시 예약한다 (ent-day 가 dumps\ent-want.tsv 를 읽음)
$wantLines = @()
foreach ($s in $want) {
  $f = Join-Path $repo "content\ent\posts\$s.md"; if (-not (Test-Path $f)) { continue }
  $t = ([regex]::Match((Get-Content $f -Raw -Encoding UTF8), '(?m)^title:\s*(.+)$')).Groups[1].Value.Trim()
  $key = ($t -replace '[\s·,.?!()]', ''); if ($key.Length -gt 22) { $key = $key.Substring(0, 22) }
  $hit = Get-Content $logf -Encoding UTF8 | Where-Object { $_ -match '목록: ' -and (($_ -replace '[\s·,.?!()]', '') -like "*$key*") } | Select-Object -First 1
  $m = [regex]::Match([string]$hit, '(\d{4})\.(\d{2})\.(\d{2}) (\d{2}:\d{2})')
  if ($m.Success) { $wantLines += "$s`t$($m.Groups[1].Value)-$($m.Groups[2].Value)-$($m.Groups[3].Value) $($m.Groups[4].Value)" }
}
if ($UseDraftTime) { $wantLines = @() }
Set-Content -Path (Join-Path $repo 'dumps\ent-want.tsv') -Value $wantLines -Encoding UTF8
Say "원래 예약 시각: $($wantLines -join ' · ')"
$tsv = Join-Path $out 'deleted.tsv'
$rows = @(); if (Test-Path $tsv) { $rows = @(Get-Content $tsv -Encoding UTF8 | Where-Object { $_ } | ForEach-Object { ($_ -split "`t")[1] }) }
if (-not $rows.Count) { Say '지운 예약 글이 없어 다시 예약하지 않아요 (redo.log·캡처 확인)'; Share; exit 0 }
foreach ($s in $rows) {
  $img = Join-Path $repo "content\images\$s"
  if (Test-Path $img) { Remove-Item $img -Recurse -Force -ErrorAction SilentlyContinue }
  if ($drive) { $dn = Join-Path $drive "ClaudeWorkspace\run-locks\ent\$s.done"; if (Test-Path $dn) { Remove-Item $dn -Force -ErrorAction SilentlyContinue } }
}
Say "지운 예약 글 $($rows.Count)편 — 그림·.done 지움, 새 그림으로 다시 예약 시작"
Share
& (Join-Path $PSScriptRoot 'ent-day.ps1') -Force 2>&1 | Select-Object -Last 25 | ForEach-Object { Say "  $_" }
Remove-Item (Join-Path $repo 'dumps\ent-want.tsv') -ErrorAction SilentlyContinue
$left = 0; foreach ($s in $rows) { if ($drive -and -not (Test-Path (Join-Path $drive "ClaudeWorkspace\run-locks\ent\$s.done"))) { $left++ } }
Say "끝 — 다시 예약 $($rows.Count - $left)/$($rows.Count)편"
Share
