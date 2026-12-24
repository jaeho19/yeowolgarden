// 농협 기업뱅킹 '로그인 없이 빠른조회' 2단계: 거래내역조회 화면에서 입력 → 조회 → 결과 읽기
// __ACCOUNT__ / __PASSWORD__ / __BIZNO__ 는 실행기가 채운다. 값은 출력하지 않는다.
// 입력란에 키보드 보안(E2E)이 걸려 있어 fill()은 통하지 않는다. 한 글자씩 키 입력으로 넣는다.
const bq = await openTab('https://ibz.nonghyup.com/servlet/ICSIP0010I.view');
await sleep(1500);
const dialogs = [];
try {
  bq.on('dialog', async (d) => { dialogs.push(d.message()); try { await d.accept(); } catch (e) {} });
} catch (e) { console.log('dialog handler not available'); }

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

// 값은 출력하지 않고 글자 수만 확인한다. 암호화 필드는 글자당 32자다.
const chk = await bq.evaluate(() => {
  const len = (id) => (document.getElementById(id).value || '').length;
  const e2e = (n) => Array.from(document.getElementsByName(n)).map((x) => (x.value || '').length).filter((n) => n > 0);
  return { acno: len('acno'), pw: len('io_pw_30'), rlno: len('rlno'), E2E_acno: e2e('E2E_acno'), E2E_pw: e2e('E2E_io_pw_30'), E2E_rlno: e2e('E2E_rlno') };
});
console.log('입력 글자 수:', JSON.stringify(chk));
// 하나라도 어긋나면 조회를 누르지 않는다 (틀린 값으로 조회하면 오류 횟수가 쌓인다)
const ok = chk.acno === ACCT.length && chk.pw === 4 && chk.rlno === 10
  && chk.E2E_acno.length === 1 && chk.E2E_acno[0] === 32 * ACCT.length
  && chk.E2E_pw.length === 1 && chk.E2E_pw[0] === 128
  && chk.E2E_rlno.length === 1 && chk.E2E_rlno[0] === 320;
if (!ok) throw new Error('입력란에 값이 제대로 들어가지 않아 조회를 누르지 않고 중단함');

await bq.getByRole('radio', { name: '입금', exact: true }).check();
await bq.getByRole('link', { name: '조회', exact: true }).click();
await sleep(3500);
console.log('조회 후 주소:', bq.url(), '| 제목:', await bq.title());
console.log('알림창:', JSON.stringify(dialogs));
const after = await snapshot(bq);
const lines = after.tree.split(String.fromCharCode(10));
const from = lines.findIndex((l) => /조회결과|거래내역 조회 결과|계좌정보|조회기간 :|거래일/.test(l));
console.log(lines.slice(from > 0 ? from - 3 : Math.max(0, lines.length - 60)).join(String.fromCharCode(10)));
