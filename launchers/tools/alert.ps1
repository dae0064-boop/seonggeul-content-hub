# 예약 실패 알림 창 (2026-10-19 사용자: "티스토리가 안 됐으면 말을 했었어야지").
# 아침 확인 보고는 따로 열어야 보이는 클라우드 대화라 놓치기 쉽다. 그래서 PC 화면에 바로 창을 띄운다.
# 창은 따로 뜨는 작은 프로그램이라 자동 실행을 멈추지 않는다. 확인을 누르면 닫힌다.
param([Parameter(Mandatory = $true)][string]$Title, [Parameter(Mandatory = $true)][string]$Message)
# 같은 제목의 알림은 3시간에 한 번만 — 날짜마다 실패하면 창이 줄줄이 떠서 하던 일이 끊겼다 (2026-12-29 사용자)
$mk = Join-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) ('dumps\alert-' + ($Title -replace '[^0-9A-Za-z가-힣]', '') + '.txt')
# 2026-12-31 사용자 "새창좀 적당히 띄워": 같은 제목은 하루 한 번, 모든 알림을 합쳐 하루 3개까지 (나머지는 기록만 — 아침 확인이 보고한다)
if ((Test-Path $mk) -and (Get-Item $mk).LastWriteTime.Date -eq (Get-Date).Date) { exit 0 }
# 2026-12-31 사용자 "3시간마다 하루 1번만해 나머지는 하지마": 알림 창·로그인 창을 모두 합쳐 하루 한 개만 띄운다 (dumps\popup-<날짜>.txt)
$pop = Join-Path (Split-Path $mk -Parent) ('popup-' + (Get-Date -Format 'yyyy-MM-dd') + '.txt')
if (Test-Path $pop) { exit 0 }
Get-Date -Format s | Set-Content $pop -ErrorAction SilentlyContinue
Get-Date -Format s | Set-Content $mk -ErrorAction SilentlyContinue
$t = $Title -replace "'", "''"
$m = $Message -replace "'", "''"
# 한글·줄바꿈이 명령줄에서 깨지지 않게 -EncodedCommand 로 넘긴다
$cmd = "(New-Object -ComObject WScript.Shell).Popup('$m', 0, '$t', 48) | Out-Null"
$enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($cmd))
Start-Process powershell -WindowStyle Hidden -ArgumentList @('-NoProfile', '-EncodedCommand', $enc)
