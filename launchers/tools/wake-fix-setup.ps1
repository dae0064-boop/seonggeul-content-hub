# 깬 뒤 반복 작업 되살리기(SeonggeulWakeFix)를 등록한다 — 로그인·잠금 풀 때 wake-fix.ps1 (창 없음). ensure-retry 가 -IfMissing 으로 부른다. -Remove 로 끈다.
param([switch]$Remove, [switch]$IfMissing)
$name = 'SeonggeulWakeFix'
if ($Remove) { Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue; Write-Host '깬 뒤 되살리기를 껐어요.'; exit 0 }
if ($IfMissing -and (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue)) { exit 0 }
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "`"$(Join-Path $PSScriptRoot 'hidden.vbs')`" `"$(Join-Path $PSScriptRoot 'wake-fix.ps1')`"" -WorkingDirectory $repo
$user = "$env:USERDOMAIN\$env:USERNAME"
$logon = New-ScheduledTaskTrigger -AtLogOn -User $user
$cls = Get-CimClass -Namespace Root/Microsoft/Windows/TaskScheduler -ClassName MSFT_TaskSessionStateChangeTrigger
$unlock = New-CimInstance -CimClass $cls -ClientOnly -Property @{ StateChange = 8; UserId = $user }
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 5) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $name -Action $action -Trigger @($logon, $unlock) -Settings $settings -Principal $principal -Description '절전에서 깬 뒤 멈춘 반복 작업(요청 지킴이·절전 담당·연예 지킴이) 다시 등록' -Force | Out-Null
Write-Host '깬 뒤 되살리기를 등록했어요: 로그인·잠금 풀 때'
