// 크롬 창을 앞으로 가져오지 않고 '포커스가 있는 것처럼'만 만든다 (2026-12-11 사용자 — "컴터로 다른 작업 중에는 먼저 뜨지 않도록").
//   예전에는 붙여넣기(클립보드) 전에 page.bringToFront() 를 불러, 사람이 쓰던 창 앞으로 자동화 크롬이 튀어나왔다.
//   Emulation.setFocusEmulationEnabled 를 켜면 페이지는 포커스가 있다고 여겨(클립보드·키 입력이 그대로 됨) 창은 뒤에 남는다.
//   CDP 세션을 못 열면 아무것도 하지 않는다 — 붙여넣기는 다음 방법(붙여넣기 이벤트·키보드)으로 넘어간다.
export async function quietFocus(page) {
  try {
    const s = await page.context().newCDPSession(page);
    await s.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    return true;
  } catch { return false; }
}
