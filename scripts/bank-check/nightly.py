# -*- coding: utf-8 -*-
"""입금 자동 조회. 매일 밤 9시, 접수 첫 3일(2027-02-01~03)은 10시~22시 한 시간마다 (register-task.ps1).

농협 기업뱅킹 '로그인 없이 빠른조회'로 두 계좌(호정, 케이제이팜)의 최근 입금 내역을 읽어
홈페이지의 입금 수신 주소로 보낸다. 대조와 확정은 홈페이지가 한다.

사용: python scripts/bank-check/nightly.py                 두 계좌를 조회해 보낸다
      python scripts/bank-check/nightly.py --only hojeong  한 계좌만
      python scripts/bank-check/nightly.py --dry-run       조회만 하고 보내지 않는다

지키는 것
- 조회 값과 전송 열쇠는 C:\\Users\\<사용자>\\.yeowol\\bank.env 에서만 읽는다
  (HOJEONG_ACCOUNT / HOJEONG_PASSWORD / HOJEONG_BIZNO, KJFARM_*, SITE_INGEST_URL, SITE_INGEST_TOKEN)
- 값은 임시 스크립트에만 넣고 실행 뒤 지운다. 화면과 기록에 남기지 않는다
- 조회 화면만 다룬다. 입력한 글자 수가 맞을 때만 조회를 누른다 (history.js)
- 조회를 누른 뒤에 실패하면 그 계좌는 그날 다시 조회하지 않는다
  (틀린 값으로 조회가 쌓이면 계좌 비밀번호가 잠길 수 있다)
- 잔액은 지문을 만드는 데만 쓰고 보내지 않는다
- 결과는 C:\\Users\\<사용자>\\.yeowol\\logs\\nightly-YYYY-MM.log 에 건수만 남긴다
"""
import argparse
import datetime as dt
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import unicodedata
import urllib.error
import urllib.request

HOME = os.path.join(os.path.expanduser("~"), ".yeowol")
ENV_PATH = os.path.join(HOME, "bank.env")
LOG_DIR = os.path.join(HOME, "logs")
STATE_PATH = os.path.join(LOG_DIR, "nightly-state.json")
HERE = os.path.dirname(os.path.abspath(__file__))
TEMPLATE_PATH = os.path.join(HERE, "history.js")

CORPS = ("HOJEONG", "KJFARM")
# 조회 기간. 겹쳐 읽어도 홈페이지가 지문으로 걸러 낸다
PERIOD_LABEL = "1주일"
KST = dt.timezone(dt.timedelta(hours=9))
ASIDE_TIMEOUT_SEC = 170
SEND_TIMEOUT_SEC = 60
# 홈페이지가 한 번에 다 처리하지 못하면 같은 내용을 다시 보낸다
MAX_SEND_ROUNDS = 10
# 창 없이 실행될 때(pythonw) 검은 창이 뜨지 않게 한다
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


class FetchError(Exception):
    """조회 실패. queried 는 조회 단추를 누른 뒤인지, retryable 은 바로 다시 해 볼 만한지다."""

    def __init__(self, reason, queried, retryable=False):
        super().__init__(reason)
        self.reason = reason
        self.queried = queried
        self.retryable = retryable


def now_kst():
    return dt.datetime.now(KST).replace(microsecond=0)


# ─────────────────────────────────────────────────────────
# 설정과 기록
# ─────────────────────────────────────────────────────────
def load_env(path):
    out = {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            out[key.strip()] = value.strip()
    return out


def account_values(env, corp):
    """계좌번호, 계좌 비밀번호, 사업자번호. 형식이 틀리면 ValueError (값은 문장에 넣지 않는다)."""
    acct = env.get(f"{corp}_ACCOUNT", "")
    pw = env.get(f"{corp}_PASSWORD", "")
    biz = env.get(f"{corp}_BIZNO", "")
    ok = acct.isdigit() and pw.isdigit() and len(pw) == 4 and biz.isdigit() and len(biz) == 10
    if not ok:
        raise ValueError(
            f"bank.env 의 {corp}_ACCOUNT(숫자만), {corp}_PASSWORD(숫자 4자리), "
            f"{corp}_BIZNO(숫자 10자리)를 확인하세요"
        )
    return acct, pw, biz


def mask(text, secrets=()):
    """기록에 남기기 전에 조회 값과 긴 숫자를 가린다."""
    for secret in sorted((s for s in secrets if s), key=len, reverse=True):
        text = text.replace(secret, "[가림]")
    return re.sub(r"\d{6,}", "[숫자]", text)


def log(line):
    stamped = f"{now_kst().isoformat()} {line}"
    try:
        os.makedirs(LOG_DIR, exist_ok=True)
        path = os.path.join(LOG_DIR, f"nightly-{now_kst():%Y-%m}.log")
        with open(path, "a", encoding="utf-8") as f:
            f.write(stamped + "\n")
    except OSError:
        pass
    if sys.stdout is not None:
        print(stamped)


def load_state():
    try:
        with open(STATE_PATH, encoding="utf-8") as f:
            state = json.load(f)
        return state if isinstance(state, dict) else {}
    except (OSError, ValueError):
        return {}


def save_state(state):
    os.makedirs(LOG_DIR, exist_ok=True)
    with open(STATE_PATH, "w", encoding="utf-8") as f:
        json.dump(state, f, ensure_ascii=False, indent=2)


def blocked_today(state, corp, today):
    """오늘 이 계좌의 조회가 조회 단추를 누른 뒤에 실패했는가."""
    entry = state.get(corp)
    return isinstance(entry, dict) and entry.get("date") == today


# ─────────────────────────────────────────────────────────
# 지문과 표 읽기
# ─────────────────────────────────────────────────────────
def row_key(corp, tx_at, amount, depositor, balance):
    """입금 지문. 홈페이지의 lib/bank/row-key.ts 와 같은 값을 낸다."""
    text = f"{corp}|{tx_at}|{amount}|{depositor.strip()}|{balance}"
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


# 머리글 이름. 공백과 '(원)'을 지운 뒤 비교한다 (홈페이지의 lib/bank/excel.ts 와 같다)
HEADER_ALIASES = {
    "dateTime": ("거래일시",),
    "date": ("거래일자", "거래일"),
    "time": ("거래시간", "거래시각"),
    "deposit": ("입금금액", "입금액"),
    "balance": ("거래후잔액", "잔액"),
    "depositor": ("거래기록사항", "기록사항"),
    "memo": ("거래내용",),
}
DATE_RE = re.compile(r"(\d{4})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{1,2})")
TIME_RE = re.compile(r"(\d{1,2}):(\d{2})(?::(\d{2}))?")


def header_key(text):
    text = unicodedata.normalize("NFKC", text or "")
    return re.sub(r"\s+", "", re.sub(r"\(.*?\)", "", text))


def find_columns(heads):
    keys = [header_key(h) for h in heads]
    cols = {}
    for name, aliases in HEADER_ALIASES.items():
        for index, key in enumerate(keys):
            if key in aliases:
                cols[name] = index
                break
    missing = [n for n in ("deposit", "balance", "depositor") if n not in cols]
    # 빠른조회 화면의 표는 '거래일자' 칸에 날짜와 시각이 함께 있다 (시각 열이 따로 없다)
    if "dateTime" not in cols and "date" not in cols:
        missing.append("date")
    if missing:
        raise ValueError("표에서 열을 찾지 못함: " + ", ".join(missing))
    return cols


def to_amount(text):
    digits = re.sub(r"[,\s원]", "", text or "")
    return int(digits) if re.fullmatch(r"-?\d+", digits) else None


def to_tx_at(cells, cols):
    """'2027-02-01T12:34:39+09:00'. 날짜나 시각을 읽지 못하면 None.

    시각은 시각 열이 있으면 거기서, 없으면 날짜 칸에서 읽는다.
    """
    date_text = cells[cols["dateTime"]] if "dateTime" in cols else cells[cols["date"]]
    date = DATE_RE.search(date_text)
    time = TIME_RE.search(cells[cols["time"]]) if "time" in cols else None
    time = time or TIME_RE.search(date_text)
    if not date or not time:
        return None
    try:
        stamp = dt.datetime(
            int(date[1]), int(date[2]), int(date[3]),
            int(time[1]), int(time[2]), int(time[3] or 0),
            tzinfo=KST,
        )
    except ValueError:
        return None
    return stamp.isoformat()


def parse_rows(table):
    """표({"heads": [...], "rows": [[...]]}) → 입금 줄.

    출금 줄, 합계 줄, '내역이 없습니다' 줄은 건너뛴다.
    입금 줄인데 일시나 잔액을 읽지 못하면 ValueError 다 (빠뜨린 채 보내지 않는다).
    """
    cols = find_columns(table["heads"])
    width = max(cols.values()) + 1
    out = []
    for cells in table["rows"]:
        if len(cells) < width:
            continue
        amount = to_amount(cells[cols["deposit"]])
        if not amount or amount <= 0:
            continue
        date_text = cells[cols["dateTime"]] if "dateTime" in cols else cells[cols["date"]]
        if not DATE_RE.search(date_text):
            continue
        tx_at = to_tx_at(cells, cols)
        balance = to_amount(cells[cols["balance"]])
        if tx_at is None or balance is None:
            raise ValueError("입금 줄의 일시나 잔액을 읽지 못함")
        memo = cells[cols["memo"]].strip() if "memo" in cols else ""
        out.append(
            {
                "txAt": tx_at,
                "amountKrw": amount,
                "depositor": cells[cols["depositor"]].strip(),
                "bankMemo": memo or None,
                "balanceKrw": balance,
            }
        )
    return out


# ─────────────────────────────────────────────────────────
# 조회 (Aside)
# ─────────────────────────────────────────────────────────
MARK_RE = re.compile(r"@@(\w+) (.*?) @@")


def parse_output(text):
    """history.js 가 찍은 '@@이름 JSON @@' 줄을 모은다. STAGE 는 차례대로 목록에 담는다."""
    marks = {"STAGE": []}
    for name, raw in MARK_RE.findall(text):
        try:
            value = json.loads(raw)
        except ValueError:
            continue
        if name == "STAGE":
            marks["STAGE"].append(value)
        else:
            marks[name] = value
    return marks


def interpret(marks):
    """history.js 의 결과 → 입금 줄. 실패면 FetchError."""
    stages = marks.get("STAGE", [])
    if "clicked" not in stages:
        if "input-mismatch" in stages:
            # 키 입력이 씹힌 것이다. 조회를 누르지 않았으니 한 번 다시 해도 된다
            raise FetchError("입력란에 값이 들어가지 않음", False, retryable=True)
        if "PERIOD" in marks and marks["PERIOD"] is None:
            raise FetchError("조회 기간을 고르지 못함", False)
        raise FetchError("조회 화면을 다루지 못함", False)

    dialogs = marks.get("DIALOGS") or []
    if dialogs:
        shown = " / ".join(str(d)[:60] for d in dialogs[:2])
        raise FetchError("은행 알림: " + mask(shown), True)
    table = marks.get("TABLE")
    if not table:
        raise FetchError("조회 결과 표를 찾지 못함", True)
    if marks.get("MORE"):
        raise FetchError("결과가 여러 쪽이라 끝까지 읽지 못함", True)
    try:
        return parse_rows(table)
    except (ValueError, KeyError, IndexError, TypeError) as error:
        raise FetchError(f"표를 읽지 못함: {error}", True)


def run_history(corp, env):
    """Aside 로 조회 화면을 다루고 history.js 가 찍은 글자를 돌려준다. 값은 임시 파일에만 있다."""
    acct, pw, biz = account_values(env, corp)
    with open(TEMPLATE_PATH, encoding="utf-8") as f:
        template = f.read()
    script = (
        template.replace("__ACCOUNT__", json.dumps(acct))
        .replace("__PASSWORD__", json.dumps(pw))
        .replace("__BIZNO__", json.dumps(biz))
        .replace("__PERIOD__", json.dumps(PERIOD_LABEL, ensure_ascii=False))
    )
    fd, tmp = tempfile.mkstemp(suffix=".js", prefix="yeowol_bank_")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(script)
        done = subprocess.run(
            [
                "aside", "repl", "--agent", "claude-code",
                "--title", "여월농장 입금 자동 조회 (조회만)",
                "--file", tmp,
            ],
            capture_output=True,
            timeout=ASIDE_TIMEOUT_SEC,
            creationflags=NO_WINDOW,
        )
    finally:
        try:
            os.remove(tmp)
        except OSError:
            pass
    return (done.stdout or b"").decode("utf-8", "replace") + (done.stderr or b"").decode(
        "utf-8", "replace"
    )


def fetch_account(corp, env):
    """한 계좌를 조회한다. (입금 줄, 조회한 시각, history.js 의 결과)를 돌려준다. 실패면 FetchError.

    입력란에 값이 안 들어가 조회를 누르지 않은 경우만 한 번 다시 한다.
    """
    last = None
    for _ in range(2):
        try:
            text = run_history(corp, env)
        except subprocess.TimeoutExpired:
            # 어디까지 갔는지 모른다. 조회를 눌렀을 수 있으니 오늘은 다시 하지 않는다
            raise FetchError("시간 초과", True)
        except OSError:
            raise FetchError("Aside 를 실행하지 못함", False)
        marks = parse_output(text)
        try:
            return interpret(marks), now_kst(), marks
        except FetchError as error:
            error.marks = marks
            if not error.retryable:
                raise
            last = error
    raise last


# ─────────────────────────────────────────────────────────
# 전송
# ─────────────────────────────────────────────────────────
def build_payload(corp, rows, fetched_at):
    """홈페이지로 보낼 내용. 잔액은 지문에만 쓰고 넣지 않는다."""
    return {
        "account": corp,
        "status": "OK",
        "fetchedAt": fetched_at.isoformat(),
        "rows": [
            {
                "txAt": row["txAt"],
                "amountKrw": row["amountKrw"],
                "depositor": row["depositor"][:60],
                "bankMemo": row["bankMemo"][:60] if row["bankMemo"] else None,
                "rowKey": row_key(
                    corp, row["txAt"], row["amountKrw"], row["depositor"], row["balanceKrw"]
                ),
            }
            for row in rows
        ],
    }


def failure_payload(corp, reason, at):
    return {
        "account": corp,
        "status": "FAILED",
        "fetchedAt": at.isoformat(),
        "reason": reason[:200],
        "rows": [],
    }


def post_json(url, token, payload):
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json; charset=utf-8",
            "Authorization": f"Bearer {token}",
        },
    )
    with urllib.request.urlopen(request, timeout=SEND_TIMEOUT_SEC) as response:
        return json.loads(response.read().decode("utf-8"))


def send(url, token, payload):
    """보낸다. 홈페이지가 다 끝내지 못했으면(done: false) 같은 내용을 다시 보낸다.

    이미 넣은 입금은 홈페이지가 건너뛰므로 여러 번 보내도 안전하다.
    """
    total = {"new": 0, "matched": 0, "unmatched": 0, "rematched": 0}
    for _ in range(MAX_SEND_ROUNDS):
        result = post_json(url, token, payload)
        for key in total:
            total[key] += int(result.get(key, 0))
        if result.get("done", True):
            return total
    raise RuntimeError("홈페이지가 끝까지 처리하지 못함")


def describe(error):
    if isinstance(error, urllib.error.HTTPError):
        return f"HTTP {error.code}"
    if isinstance(error, urllib.error.URLError):
        return "홈페이지에 닿지 못함"
    return mask(str(error))


# ─────────────────────────────────────────────────────────
# 실행
# ─────────────────────────────────────────────────────────
def run_account(corp, env, url, token, state, today, dry_run):
    """한 계좌를 조회해 보낸다. 잘 끝났으면 True."""
    if blocked_today(state, corp, today):
        log(f"{corp} SKIP 오늘 조회가 실패해 다시 조회하지 않음 (내일 다시 한다)")
        return False

    try:
        rows, fetched_at, _marks = fetch_account(corp, env)
    except ValueError as error:
        log(f"{corp} FAILED {error}")
        return False
    except FetchError as error:
        if error.queried:
            state[corp] = {"date": today, "reason": error.reason}
            save_state(state)
        log(f"{corp} FAILED {error.reason}")
        controls = getattr(error, "marks", {}).get("CONTROLS")
        if dry_run and controls:
            log(f"{corp} 화면의 단추와 라벨: {mask(' | '.join(map(str, controls)))}")
        if not dry_run:
            try:
                post_json(url, token, failure_payload(corp, error.reason, now_kst()))
            except (urllib.error.URLError, ValueError) as send_error:
                log(f"{corp} SEND_FAILED 실패 보고를 보내지 못함: {describe(send_error)}")
        return False

    if dry_run:
        log(f"{corp} OK rows={len(rows)} (보내지 않음)")
        return True
    try:
        total = send(url, token, build_payload(corp, rows, fetched_at))
    except (urllib.error.URLError, RuntimeError, ValueError) as error:
        log(f"{corp} SEND_FAILED rows={len(rows)} {describe(error)}")
        return False
    log(
        f"{corp} OK rows={len(rows)} new={total['new']} matched={total['matched']} "
        f"unmatched={total['unmatched']} rematched={total['rematched']}"
    )
    return True


def main(argv=None):
    parser = argparse.ArgumentParser(description="여월농장 입금 자동 조회")
    parser.add_argument("--only", choices=[c.lower() for c in CORPS], help="한 계좌만 조회한다")
    parser.add_argument("--dry-run", action="store_true", help="조회만 하고 보내지 않는다")
    args = parser.parse_args(argv)

    try:
        env = load_env(ENV_PATH)
    except OSError:
        log(f"FAILED bank.env 를 읽지 못함: {ENV_PATH}")
        return 1
    # 시험할 때는 환경변수로 바꿔 줄 수 있다
    url = os.environ.get("SITE_INGEST_URL") or env.get("SITE_INGEST_URL", "")
    token = os.environ.get("SITE_INGEST_TOKEN") or env.get("SITE_INGEST_TOKEN", "")
    if not args.dry_run and not (url and token):
        log("FAILED bank.env 에 SITE_INGEST_URL, SITE_INGEST_TOKEN 이 없음")
        return 1

    corps = [args.only.upper()] if args.only else list(CORPS)
    state = load_state()
    today = now_kst().date().isoformat()
    results = [run_account(corp, env, url, token, state, today, args.dry_run) for corp in corps]
    return 0 if all(results) else 1


if __name__ == "__main__":
    # 작업 스케줄러가 pythonw 로 띄우면 표준출력이 없다
    if sys.stdout is not None and hasattr(sys.stdout, "buffer"):
        sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
    sys.exit(main())
