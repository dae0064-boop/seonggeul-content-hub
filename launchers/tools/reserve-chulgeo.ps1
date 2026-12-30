# 날짜 지정 예약 — 철거만 따로 (2026-12-12 사용자 "동시에 진행되게").
#   reserve-dates.ps1 이 네이버·티스토리(9222 크롬)를 하는 동안 철거(9223 크롬)를 같은 날짜들로 나란히 예약한다.
#   이미 예약된 글(.done)은 chulgeo-day 가 건너뛴다. 먼저 시작한 reserve-chulgeo 가 있으면 끝날 때까지 기다린다.
param([string]$Dates = '', [string]$Log = '')
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Set-Location $repo
function Say($s) { $l = "$(Get-Date -Format 'HH:mm:ss') [철거] $s"; Write-Host $l; if ($Log) { Add-Content -Path $Log -Value $l -Encoding UTF8 } }
Add-Type -Namespace SgResvC -Name Awake -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
[SgResvC.Awake]::SetThreadExecutionState([uint32]'0x80000001') | Out-Null
$me = Get-CimInstance Win32_Process -Filter "ProcessId=$PID" -ErrorAction SilentlyContinue
for ($k = 0; $k -lt 4320; $k++) {
  $older = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessId -ne $PID -and $_.Name -match '^(powershell|pwsh)' -and $_.ProcessId -ne $me.ParentProcessId -and $_.CommandLine -match 'reserve-chulgeo\.ps1|chulgeo-day\.ps1' -and $me -and $_.CreationDate -lt $me.CreationDate })
  if (-not $older.Count) { break }
  if ($k % 10 -eq 0) { Say "먼저 돌던 철거 작업이 끝나길 기다려요 ($($older.Count)개)" }
  Start-Sleep -Seconds 60
}
$list = @($Dates -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ -match '^\d{4}-\d{2}-\d{2}$' } | Sort-Object -Unique)
Say "시작 — $($list -join ', ')"
foreach ($d in $list) {
  Say "$d 철거"
  & (Join-Path $PSScriptRoot 'chulgeo-day.ps1') -Date $d -NoShare 2>&1 | Select-Object -Last 5 | ForEach-Object { Say "  $_" }
  # 결과를 기록에 남긴다 (철거는 실패해도 기록에 아무 말이 없어 로그인 풀린 걸 몰랐다 — 2026-12-29)
  $dl = Join-Path $repo "dumps\day-$d-chulgeo.log"
  if (Test-Path $dl) { Get-Content $dl -Tail 60 -Encoding UTF8 | Where-Object { $_ -match '^2\d{3}-.*(예약발행|실패|임시저장|내일로)|❌|이미 .*예약돼|오늘 올릴 원고가 없' } | Select-Object -Last 14 | ForEach-Object { Say "  $_" } }
}
Say '철거 끝'
