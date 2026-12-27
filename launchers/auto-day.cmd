@echo off
chcp 65001 >nul
REM 작업 스케줄러가 매일 아침 부르는 실행기. 사람이 누를 키가 없으므로 pause 를 두지 않는다.
REM 최신 원고를 받고, 오늘 원고 전부 이미지 → 예약발행(publish_at 시각)까지 한다.
cd /d "%~dp0.."
REM Same PC: wait while another morning run (manual double-click or retry) is still going, so images are never made twice at once       
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\wait-turn.ps1" || exit /b 0
REM Generated .json/.html are rebuilt on this PC. Drop local copies so pull never stops (2026-10-03).
git checkout -q -- "content/posts/*.json" "content/tistory/*.json" "content/tistory/*.html" 2>nul
git checkout -q main
git pull -q
REM 2026-10-05: the lines above must keep the same byte length (cmd keeps reading this file at the same offset after git pull updates it).
REM 2026-11-26 user: GOMS and review drafts removed (no insurance Word step).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\draft-day.ps1" -Reserve %*
REM 2026-11-13 user: each morning reserves only TODAY (blog 10, chulgeo 10, tistory 5). No more reserving the next 2 days ahead (reserve-week.cmd only when away).
REM Tistory: same day, 30 minutes after each Naver slot (publish_at in content\tistory). Skips if no posts.
REM -RetryDrafts: posts that were only saved as drafts last time are reserved again (was tistory-reserve.cmd)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\tistory-day.ps1" -Reserve -RetryDrafts
REM 내 블로그 통계(유입 검색어·글별 조회수)를 읽기만 하고 Drive 로 올린다
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\blog-stats.ps1"
REM 티스토리 상태(방문 통계·유입·애드센스 연동·구글 색인)를 읽기만 하고 Drive 로 올린다 (2026-10-14)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\tistory-stats.ps1"
REM 주간 블로그 리포트 자료: 빠진 날 채우기 + 월~토 집계 (2026-12-17, routines\weekly-report.md)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\weekly-report.ps1"
REM 색인 안 된 티스토리 글을 구글 서치 콘솔에 하루 10편씩 색인 생성 요청 (2026-10-26)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\sc-request.ps1"
REM 다음 원고 키워드 후보의 월간 검색량을 조회해 Drive 로 올린다 (content\calendar\keyword-queue.txt)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\keyword-volume.ps1"
REM 다른 블로그 살펴보기 요청이 있으면 (content\research\blog-snapshot.txt) 읽기만 하고 Drive 로 올린다
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\blog-snapshot.ps1"
REM 내 블로그 댓글을 읽기만 하고 Drive 로 올린다 — 아침 확인이 답글 초안을 쓴다 (2026-11-13)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\blog-comments.ps1"
REM 다와이철거 홍보 블로그 (breakandbuild): 2026-11-09 사용자 지시로 다시 켬 — 블로그 2 전용 크롬(9223, blog2-chrome)으로 예약발행
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\chulgeo-day.ps1"
REM 2026-12-27 user: read demolition blog stats and keyword volumes (read only), upload to Drive
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\chulgeo-insight.ps1"
REM 연예 이슈 블로그 (skwon_): 2026-12-01 사용자 "하루 5편, 예약까지 자동" — 블로그 3 전용 크롬(9224, blog3-chrome)으로 예약발행
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\ent-day.ps1"
REM 2026-11-11 user: no GOMS in the morning at all. GOMS login/register/approval reads only when the user asks (goms-request.ps1).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\threads-setup.ps1" -IfMissing
REM 지난 날짜 그림·화면 기록을 이 PC 에서 지운다 (2026-10-05 사용자: 발행이 끝난 지난 것은 삭제)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\cleanup.ps1"
REM 예전에 등록한 PC 라도 "다시 시도" 시각이 생기게 한다 (한 번만 바뀐다)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\ensure-retry.ps1"
REM 2026-12-26: Naver keeps only 100 reserved posts. Every morning fill the free slots with the next posts (runs by itself after this).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\reserve-fill.ps1"
REM 2026-10-09 사용자: 작업이 다 끝나면 묻는 창을 띄우고 10분 동안 대답이 없으면 PC 를 완전히 끈다. 남은 글이 있으면 켜 둔다
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\auto-shutdown.ps1"
