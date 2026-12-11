# 알림 (2026-10-19 사용자: "티스토리가 안 됐으면 말을 했었어야지" — PC 화면에 바로 알린다).
# 2026-12-11 사용자 "컴터로 다른 작업 중에는 알림이 먼저 뜨지 않도록 — 작업할 때마다 알림 와서 꺼지면 짜증":
#   예전에는 확인 창(Popup)을 맨 앞에 띄워 쓰던 창의 입력을 빼앗았다. 이제는
#   ① 윈도우 알림(오른쪽 아래 토스트)으로만 알린다 — 쓰던 창을 가리거나 키보드를 빼앗지 않고, 놓쳐도 알림 센터(윈도우 키 + N)에 남는다.
#   ② 토스트가 안 되는 PC 면 dumps\alert-queue.txt 에 적어 두고, 사람이 5분 넘게 PC 를 안 만질 때 sleeper(5분마다)가 alert-flush.ps1 로 띄운다.
#   어느 쪽이든 작업 중인 창 앞으로 튀어나오지 않는다. 자동 실행도 멈추지 않는다.
param([Parameter(Mandatory = $true)][string]$Title, [Parameter(Mandatory = $true)][string]$Message)
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent

function Show-SgToast([string]$t, [string]$m) {
  $esc = { param($s) [Security.SecurityElement]::Escape($s) }
  $lines = @($m -split "`r?`n" | Where-Object { $_.Trim() })
  $body = ($lines | Select-Object -First 3 | ForEach-Object { "<text>$(& $esc $_.Trim())</text>" }) -join ''
  $xml = "<toast duration=`"long`"><visual><binding template=`"ToastGeneric`"><text>$(& $esc $t)</text>$body</binding></visual><audio silent=`"true`"/></toast>"
  # 토스트는 작업 스케줄러 창 없는 powershell 에서도 뜨지만, 혹시 막히면 오류로 떨어져 아래 대기열로 간다
  $cmd = @"
`$ErrorActionPreference = 'Stop'
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
`$x = New-Object Windows.Data.Xml.Dom.XmlDocument
`$x.LoadXml([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('$([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($xml)))')))
`$n = [Windows.UI.Notifications.ToastNotification]::new(`$x)
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe').Show(`$n)
"@
  $enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($cmd))
  $p = Start-Process powershell -WindowStyle Hidden -PassThru -Wait -ArgumentList @('-NoProfile', '-NonInteractive', '-EncodedCommand', $enc)
  return ($p.ExitCode -eq 0)
}

$ok = $false
try { $ok = Show-SgToast $Title $Message } catch { $ok = $false }
if (-not $ok) {
  # 토스트가 안 되면 대기열에 — 사람이 쉬고 있을 때만 창으로 띄운다 (alert-flush.ps1)
  $q = Join-Path $repo 'dumps\alert-queue.txt'
  New-Item -ItemType Directory -Force -Path (Split-Path $q) | Out-Null
  $one = ($Message -replace "`r?`n", ' ⏎ ')
  "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')`t$Title`t$one" | Add-Content -Encoding UTF8 $q
}
