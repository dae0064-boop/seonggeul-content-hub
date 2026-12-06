# 다른 블로그로 잘못 예약된 성글벙글 글 바로잡기 — 2026-12-07 고장: 성글벙글 12/11 글 10편이 9222 크롬에서 연예 블로그(skwon_) 글쓰기로 열려 그 블로그에 예약됐다.
#   Drive ClaudeWorkspace\wrong-blog-request.txt (첫 줄 = 날짜들, 쉼표) → 2분 지킴이(goms-request.ps1)가 띄운다.
#   1) 크롬 프로세스마다 포트·프로필을 기록 (원인 확인용)
#   2) 연예 블로그 크롬(9224)의 예약 목록에서 그 날짜 성글벙글 원고(content\posts)와 제목이 같은 글만 지운다 (naver-reserved --delete, 한 편 먼저 확인)
#   3) 지운 글의 Drive run-locks\<날짜>\<슬러그>.done 을 지운다 — 성글벙글 블로그로 다시 예약되게
#   4) 성글벙글 크롬 프로필(seonggeul-chrome)에 네이버 로그아웃 → 로그인 화면을 띄운다. 사용자가 seongdaeeyo 로 로그인하면 Claude 가 다시 예약을 건다
#   기록은 Drive run-logs\wrong-blog-*.
param([string]$Dates = '')
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Set-Location $repo
git pull -q --ff-only 2>$null
. (Join-Path $PSScriptRoot 'lib-drive.ps1')
. (Join-Path $PSScriptRoot 'lib-detach.ps1')
$drive = Find-MyDrive
$stamp = Get-Date -Format 'yyyy-MM-dd_HHmm'
$out = Join-Path $repo "dumps\wrong-blog-$stamp"
New-Item -ItemType Directory -Force -Path $out | Out-Null
$logf = Join-Path $out 'fix.log'
function Say($s) { $l = "$(Get-Date -Format 'HH:mm:ss') $s"; Write-Host $l; Add-Content -Path $logf -Value $l -Encoding UTF8 }
function Share { if ($drive) { $dest = Join-Path $drive "ClaudeWorkspace\run-logs\wrong-blog-$stamp-$env:COMPUTERNAME"; New-Item -ItemType Directory -Force -Path $dest | Out-Null; Copy-Item (Join-Path $out '*') $dest -Recurse -Force -ErrorAction SilentlyContinue } }
$list = @($Dates -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ -match '^\d{4}-\d{2}-\d{2}$' })
Say "잘못 예약된 성글벙글 글 바로잡기 — $($list -join ', ')"
# 1) 크롬 프로세스 (메인 프로세스만: --type 없는 것)
foreach ($p in @(Get-CimInstance Win32_Process -Filter "Name = 'chrome.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -and $_.CommandLine -notmatch '--type=' })) {
  $port = ([regex]::Match($p.CommandLine, 'remote-debugging-port=(\d+)')).Groups[1].Value
  $prof = ([regex]::Match($p.CommandLine, 'user-data-dir=("?)([^" ]+)')).Groups[2].Value
  Say "크롬 pid $($p.ProcessId) 포트 $(if ($port) { $port } else { '없음' }) 프로필 $(if ($prof) { Split-Path $prof -Leaf } else { '기본' }) 시작 $($p.CreationDate)"
}
# 2) 연예 블로그 크롬에서 지우기
$Port = 9224
function CdpUp { try { Invoke-RestMethod "http://localhost:$Port/json/version" -TimeoutSec 3 | Out-Null; $true } catch { $false } }
if (-not (CdpUp)) { Start-AutoChrome -Port $Port -UserDataDir (Join-Path $env:LOCALAPPDATA 'blog3-chrome') -Repo $repo; for ($i = 0; $i -lt 25 -and -not (CdpUp); $i++) { Start-Sleep 1 } }
if (CdpUp) {
  & node scripts\naver-reserved.mjs skwon_ --delete --dates ($list -join ',') --dir content\posts --cdp "http://localhost:$Port" --out $out 2>&1 | ForEach-Object { Say $_ }
} else { Say '연예 블로그 크롬(9224)을 켜지 못해 지우기는 못 함' }
# 3) 지운 글 .done 지우기
$tsv = Join-Path $out 'deleted.tsv'
if (Test-Path $tsv) {
  foreach ($r in @(Get-Content $tsv -Encoding UTF8 | Where-Object { $_ })) {
    $c = $r -split "`t"; if ($drive) { $dn = Join-Path $drive "ClaudeWorkspace\run-locks\$($c[0])\$($c[1]).done"; if (Test-Path $dn) { Remove-Item $dn -Force; Say ".done 지움: $($c[1])" } }
  }
}
# 4) 성글벙글 크롬 프로필: 로그아웃 → 로그인 화면 (같은 프로필이 떠 있으면 그 창에 탭으로 열린다)
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
if (-not (Test-Path $chrome)) { $chrome = 'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe' }
if (-not (Test-Path $chrome)) { $chrome = "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe" }
$sg = Join-Path $env:LOCALAPPDATA 'seonggeul-chrome'
$running = @(Get-CimInstance Win32_Process -Filter "Name = 'chrome.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match 'seonggeul-chrome' }).Count
if (-not $running) { Start-AutoChrome -Repo $repo; Start-Sleep 5 }
Start-Process $chrome -ArgumentList "--user-data-dir=`"$sg`"", 'https://nid.naver.com/nidlogin.logout?returl=https%3A%2F%2Fnid.naver.com%2Fnidlogin.login%3Furl%3Dhttps%253A%252F%252Fblog.naver.com%252Fseongdaeeyo'
Say '성글벙글 크롬에 네이버 로그아웃 → 로그인 화면을 띄움 — seongdaeeyo 로 로그인해 주세요'
Share
