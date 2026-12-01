# 연예 블로그 지킴이(SeonggeulEntWatch)를 작업 스케줄러에 등록한다 — 2026-12-01 사용자 "딱 9시로 정하지 말고 PC 를 켜면 진행".
#   PC 를 켜서 로그인할 때 · 잠금을 풀 때 · 07:30~22:30 30분마다 ent-day.ps1 을 창 없이 부른다.
#   ent-day 는 오늘 원고 중 .done 이 없는 것만 예약하고, 할 게 없으면 바로 끝난다(running lock 으로 겹침도 막음).
#   절전 중인 PC 를 깨우지는 않는다(사용자가 켰을 때만). 깨어나면 놓친 30분 칸을 바로 한 번 돈다.
#   ensure-retry.ps1 이 -IfMissing 으로 부른다. -Remove 로 끈다.
param([switch]$Remove, [switch]$IfMissing)
$name = 'SeonggeulEntWatch'
if ($Remove) { Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue; Write-Host '연예 블로그 지킴이를 껐어요.'; exit 0 }
if ($IfMissing -and (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue)) { exit 0 }
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$ps1 = Join-Path $PSScriptRoot 'ent-day.ps1'
$action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "`"$(Join-Path $PSScriptRoot 'hidden.vbs')`" `"$ps1`"" -WorkingDirectory $repo
$user = "$env:USERDOMAIN\$env:USERNAME"
$logon = New-ScheduledTaskTrigger -AtLogOn -User $user
$logon.Delay = 'PT2M'   # 로그인 직후 Drive·네트워크가 붙을 시간
$every = New-ScheduledTaskTrigger -Daily -At '07:30'
$every.Repetition = (New-ScheduledTaskTrigger -Once -At '07:30' -RepetitionInterval (New-TimeSpan -Minutes 30) -RepetitionDuration (New-TimeSpan -Hours 15)).Repetition
$unlockClass = Get-CimClass -Namespace Root/Microsoft/Windows/TaskScheduler -ClassName MSFT_TaskSessionStateChangeTrigger
$unlock = New-CimInstance -CimClass $unlockClass -ClientOnly -Property @{ StateChange = 8; UserId = $user; Delay = 'PT1M' }  # 8 = 잠금 풀기
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 2) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $name -Action $action -Trigger @($logon, $unlock, $every) -Settings $settings -Principal $principal `
  -Description '연예 블로그(skwon_) 지킴이: PC 를 켜거나 잠금을 풀 때 · 07:30~22:30 30분마다 오늘 원고 예약 (할 게 없으면 바로 끝남)' -Force | Out-Null
Write-Host '연예 블로그 지킴이를 등록했어요: 켤 때·잠금 풀 때·07:30~22:30 30분마다'
