# 절전에서 깬 뒤 반복 작업 되살리기 (2026-12-02) — PC 가 12/1 23:44 절전 → 12/2 13:54 깨어난 뒤
# 2분·5분·30분마다 도는 작업(SeonggeulGomsRequest·Sleeper·EntWatch)이 한 번도 돌지 않았다(다음 실행 시각만 밀림, 손으로 돌리면 정상).
# 다시 등록하면 바로 살아나서, 로그인·잠금 풀기 때 마지막 실행이 20분보다 오래된 작업만 다시 등록한다.
# 작업 SeonggeulWakeFix (wake-fix-setup.ps1) 가 부른다.
$ErrorActionPreference = 'Continue'
$fix = @{ 'SeonggeulGomsRequest' = 'goms-request-setup.ps1'; 'SeonggeulSleeper' = 'sleeper-setup.ps1' }
foreach ($name in $fix.Keys) {
  $t = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
  if (-not $t) { continue }
  $last = (Get-ScheduledTaskInfo -TaskName $name).LastRunTime
  if ($last -and ((Get-Date) - $last).TotalMinutes -lt 20) { continue }
  try { & (Join-Path $PSScriptRoot $fix[$name]) | Out-Null } catch { }
}
# 연예 지킴이는 30분 간격이라 기준을 넉넉히, 지금 도는 중이면 건드리지 않는다
$e = Get-ScheduledTask -TaskName 'SeonggeulEntWatch' -ErrorAction SilentlyContinue
if ($e -and $e.State -ne 'Running') {
  $last = (Get-ScheduledTaskInfo -TaskName 'SeonggeulEntWatch').LastRunTime
  if (-not $last -or ((Get-Date) - $last).TotalMinutes -gt 45) { try { & (Join-Path $PSScriptRoot 'ent-watch-setup.ps1') | Out-Null } catch { } }
}
