/**
 * 자동화용 크롬에 새 탭을 '뒤쪽'으로 연다 (2026-12-29 사용자 — "계속 새창 띄우지말고, 다른 작업하다가 중간에 끊기잖아").
 *
 * ctx.newPage() 와 page.bringToFront() 는 최소화된 크롬 창까지 맨 앞으로 꺼내, 사람이 하던 타자·클릭을 끊는다.
 * 여기서는 background 로 탭을 만들고 bringToFront 를 아무 일도 하지 않게 바꾼다.
 * 뒤쪽 탭에서 화면이 그려지지 않으면(클릭이 멈춤) 발행이 실패하므로, 그때만 예전 방식으로 연다.
 */
import crypto from 'node:crypto';

export async function quietPage(ctx) {
  let page = null;
  try {
    const mark = `about:blank#quiet-${crypto.randomUUID()}`;
    const cdp = await ctx.browser().newBrowserCDPSession();
    // 같은 크롬에 다른 작업이 붙어 있어도 내 탭만 집게 표시(mark)로 고른다
    const opened = ctx.waitForEvent('page', { predicate: (p) => p.url() === mark, timeout: 10000 });
    opened.catch(() => {});
    await cdp.send('Target.createTarget', { url: mark, background: true });
    page = await opened;
    await cdp.detach().catch(() => {});
    const paints = await page.evaluate(() => new Promise((r) => {
      requestAnimationFrame(() => requestAnimationFrame(() => r(true)));
      setTimeout(() => r(false), 5000);
    }));
    if (!paints) throw new Error('뒤쪽 탭이 그려지지 않음');
    page.bringToFront = async () => {};
    return page;
  } catch (e) {
    console.log(`   (뒤쪽 탭으로 열지 못해 보통 탭으로 엽니다 — ${String(e.message).split('\n')[0]})`);
    await page?.close().catch(() => {});
    return ctx.newPage();
  }
}
