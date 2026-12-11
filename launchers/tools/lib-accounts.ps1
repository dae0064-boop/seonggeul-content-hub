# 자동화용 크롬 3개의 네이버 계정 확인 (2026-12-11 고장·사용자 "이런 일이 발생하지 않도록 막아줘").
#   9222 성글벙글 = seongdaeeyo · 9223 다와이철거 = breakandbuild · 9224 연예 블로그 = skwon_
#   scripts\chrome-accounts.mjs 를 부른다. 켜져 있는 크롬만 본다.
$script:SgBlogs = @{ 9222 = '성글벙글'; 9223 = '다와이철거'; 9224 = '연예 블로그' }

function Get-ChromeAccounts {
  param([int[]]$Ports = @(9222, 9223, 9224), [switch]$FixWrong, [string]$Repo = (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent))
  $tmp = Join-Path $Repo "dumps\chrome-accounts-$PID.json"
  New-Item -ItemType Directory -Force -Path (Split-Path $tmp) | Out-Null
  $a = @((Join-Path $Repo 'scripts\chrome-accounts.mjs'), '--ports', ($Ports -join ','), '--json', $tmp, '--quiet')
  if ($FixWrong) { $a += '--fix-wrong' }
  & node @a 2>&1 | Out-Null
  $code = $LASTEXITCODE
  $r = $null
  if (Test-Path $tmp) { try { $r = Get-Content $tmp -Raw -Encoding UTF8 | ConvertFrom-Json } catch {}; Remove-Item $tmp -Force -ErrorAction SilentlyContinue }
  if (-not $r) { $r = [pscustomobject]@{ code = $code; ports = @() } }
  $r
}

# 그 블로그 크롬이 글을 올릴 수 있는 계정인지 — 못 올리면 사람에게 보일 한 줄을, 괜찮으면 '' 을 돌려준다.
#   다른 블로그 계정이 들어가 있으면 바로 로그아웃하고 로그인 화면 탭을 뒤에 열어 둔다 (그 계정 블로그로 글이 가지 않게).
#   '로그인 상태 유지'만 빠진 것은 지금은 올릴 수 있으므로 막지 않는다 (close-idle-chrome 이 그 크롬을 끄지 않는다).
function Assert-ChromeAccount {
  param([Parameter(Mandatory)][int]$Port, [string]$Repo = (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent))
  $r = Get-ChromeAccounts -Ports @($Port) -FixWrong -Repo $Repo
  $p = @($r.ports | Where-Object { $_.port -eq $Port }) | Select-Object -First 1
  if (-not $p -or -not $p.running) { return '' }   # 꺼져 있으면 각 스크립트가 원래대로 처리
  $name = $script:SgBlogs[$Port]
  if ($p.login -and $p.id -and ($p.id -ne $p.want)) {
    return "$name 크롬($Port)에 다른 블로그 계정($($p.id))이 로그인돼 있었어요. 그 계정으로 글이 가지 않게 로그아웃했어요. $($p.want) 계정으로 다시 로그인해야 해요 — Claude 에게 '$name 로그인 창 열어줘'라고 말해 주세요."
  }
  if (-not $p.login) {
    return "$name 크롬($Port)의 네이버 로그인이 풀려 있어요. Claude 에게 '$name 로그인 창 열어줘'라고 말해 주세요 ($($p.want) 계정, '로그인 상태 유지' 체크)."
  }
  ''
}
