// 농협 기업뱅킹 '로그인 없이 빠른조회' 거래내역: 입력 → 입금만 → 기간 → 조회 → 표 내보내기
// __ACCOUNT__ / __PASSWORD__ / __BIZNO__ / __PERIOD__ 는 nightly.py 가 채운다. 값은 출력하지 않는다.
// 결과는 '@@이름 JSON @@' 한 줄씩으로 내보낸다. nightly.py 가 읽고, 화면이나 기록에 옮기지 않는다.
// 입력란에 키보드 보안(E2E)이 걸려 있어 fill()은 통하지 않는다. 한 글자씩 키 입력으로 넣는다.
/* eslint-disable @typescript-eslint/no-unused-vars -- Aside REPL 에서 도는 조각이다 */
const mark = (name, value) => console.log('@@' + name + ' ' + JSON.stringify(value) + ' @@');

const bq = await openTab('https://ibz.nonghyup.com/servlet/ICSIP0010I.view');
await sleep(1500);
const dialogs = [];
try {
  bq.on('dialog', async (d) => { dialogs.push(d.message()); try { await d.accept(); } catch (e) {} });
} catch (e) { mark('NOTE', 'dialog handler not available'); }

async function typeInto(selector, text) {
  // click()은 포커스가 안 옮겨질 때가 있어 focus()를 쓴다. 키는 천천히 한 글자씩 누른다.
  await bq.locator(selector).focus();
  await sleep(900);
  for (const ch of text) { await bq.keyboard.press(ch); await sleep(170); }
  await sleep(400);
}
const ACCT = __ACCOUNT__;
await typeInto('#acno', ACCT);
await typeInto('#io_pw_30', __PASSWORD__);
await bq.getByRole('radio', { name: '법인', exact: true }).check();
await sleep(500);
await typeInto('#rlno', __BIZNO__);

// 입금 내역만 본다
await bq.getByRole('radio', { name: '입금', exact: true }).check();

// 조회 기간. 라디오, 링크, 단추 가운데 이름이 같은 것을 고른다
const PERIOD = __PERIOD__;
let periodSet = false;
for (const role of ['radio', 'link', 'button']) {
  const target = bq.getByRole(role, { name: PERIOD, exact: true });
  if ((await target.count()) > 0) {
    if (role === 'radio') await target.first().check();
    else await target.first().click();
    periodSet = true;
    break;
  }
}
mark('PERIOD', periodSet ? PERIOD : null);
if (!periodSet) {
  // 화면이 바뀌었을 때 고칠 수 있게 단추와 라벨의 글자만 내보낸다 (입력값은 들어 있지 않다)
  const controls = await bq.evaluate(() => Array.from(document.querySelectorAll('label, a, button'))
    .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
    .filter((s) => s && s.length <= 12)
    .slice(0, 150));
  mark('CONTROLS', controls);
  throw new Error('조회 기간을 고르지 못해 조회를 누르지 않고 중단함');
}
await sleep(500);

// 조회를 누르기 직전에 확인한다. 값은 내보내지 않고 글자 수만 본다. 암호화 필드는 글자당 32자다.
const chk = await bq.evaluate(() => {
  const len = (id) => (document.getElementById(id).value || '').length;
  const e2e = (n) => Array.from(document.getElementsByName(n)).map((x) => (x.value || '').length).filter((n) => n > 0);
  return { acno: len('acno'), pw: len('io_pw_30'), rlno: len('rlno'), E2E_acno: e2e('E2E_acno'), E2E_pw: e2e('E2E_io_pw_30'), E2E_rlno: e2e('E2E_rlno') };
});
// 하나라도 어긋나면 조회를 누르지 않는다 (틀린 값으로 조회하면 오류 횟수가 쌓인다)
const ok = chk.acno === ACCT.length && chk.pw === 4 && chk.rlno === 10
  && chk.E2E_acno.length === 1 && chk.E2E_acno[0] === 32 * ACCT.length
  && chk.E2E_pw.length === 1 && chk.E2E_pw[0] === 128
  && chk.E2E_rlno.length === 1 && chk.E2E_rlno[0] === 320;
if (!ok) {
  mark('STAGE', 'input-mismatch');
  throw new Error('입력란에 값이 제대로 들어가지 않아 조회를 누르지 않고 중단함');
}
mark('STAGE', 'typed');

await bq.getByRole('link', { name: '조회', exact: true }).click();
mark('STAGE', 'clicked');
await sleep(3500);
mark('DIALOGS', dialogs);

// '거래기록사항' 머리글이 있는 표를 찾아 칸의 글자를 그대로 내보낸다.
// 머리글 이름으로 칸을 고르는 일은 nightly.py 가 한다.
const table = await bq.evaluate(() => {
  const squeeze = (s) => (s || '').replace(/\s+/g, ' ').trim();
  for (const t of Array.from(document.querySelectorAll('table'))) {
    const all = Array.from(t.rows);
    // 표 안의 표(화면 배치용)에 걸리지 않게 그 줄의 칸만 본다
    const head = all.find((tr) => Array.from(tr.cells).some((c) => squeeze(c.textContent).replace(/ /g, '') === '거래기록사항'));
    if (!head) continue;
    return {
      heads: Array.from(head.cells).map((c) => squeeze(c.textContent)),
      rows: all.filter((tr) => tr !== head).map((tr) => Array.from(tr.cells).map((c) => squeeze(c.textContent))),
    };
  }
  return null;
});
mark('TABLE', table);

// 결과가 여러 쪽이면 끝까지 읽지 못한 것이다
const more = await bq.evaluate(() => Array.from(document.querySelectorAll('a, button'))
  .some((el) => /^(다음|더보기|다음페이지)$/.test((el.textContent || '').replace(/\s+/g, '')) && el.offsetParent !== null));
mark('MORE', more);
mark('STAGE', 'done');
