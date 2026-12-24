# -*- coding: utf-8 -*-
"""농협 '로그인 없이 빠른조회' 시험 실행기.

사용: python scripts/bank-check/run_quick_inquiry.py hojeong step1_login.js
      python scripts/bank-check/run_quick_inquiry.py kjfarm  step1_login.js

- 계좌번호·계좌 비밀번호·사업자번호는 C:\\Users\\<사용자>\\.yeowol\\bank.env 에서 읽는다.
- 값은 임시 스크립트에만 넣고 실행 뒤 지운다. 화면 출력에서는 가린다.
- 조회 화면만 다룬다. 이체 화면에는 들어가지 않는다.
- 은행이 오류를 돌려주면 다시 시도하지 않는다 (비밀번호 오류 누적으로 잠길 수 있다).
"""
import io
import json
import os
import subprocess
import sys
import tempfile

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")

ENV_PATH = os.path.join(os.path.expanduser("~"), ".yeowol", "bank.env")
HERE = os.path.dirname(os.path.abspath(__file__))
PREFIX = {"hojeong": "HOJEONG", "kjfarm": "KJFARM"}


def load_env(path):
    out = {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip()
    return out


def main():
    if len(sys.argv) < 3 or sys.argv[1] not in PREFIX:
        print(__doc__)
        return 2
    who, step = sys.argv[1], sys.argv[2]
    env = load_env(ENV_PATH)
    p = PREFIX[who]
    acct, pw, biz = (env.get(f"{p}_ACCOUNT", ""), env.get(f"{p}_PASSWORD", ""), env.get(f"{p}_BIZNO", ""))
    missing = [n for n, v in (("ACCOUNT", acct), ("PASSWORD", pw), ("BIZNO", biz)) if not v]
    if missing:
        print(f"bank.env 에 {p}_ 값이 비어 있습니다: {', '.join(missing)}")
        return 1
    if not (acct.isdigit() and pw.isdigit() and len(pw) == 4 and biz.isdigit() and len(biz) == 10):
        print("값 형식을 확인하세요: 계좌번호는 숫자만, 비밀번호는 숫자 4자리, 사업자번호는 숫자 10자리")
        return 1

    tmpl = open(os.path.join(HERE, step), encoding="utf-8").read()
    js = (tmpl.replace("__ACCOUNT__", json.dumps(acct))
              .replace("__PASSWORD__", json.dumps(pw))
              .replace("__BIZNO__", json.dumps(biz)))
    fd, tmp = tempfile.mkstemp(suffix=".js", prefix="yeowol_bank_")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(js)
        r = subprocess.run(
            ["aside", "repl", "--agent", "claude-code", "--title", "농협 빠른조회 시험 (조회만)", "--file", tmp],
            capture_output=True, timeout=170,
        )
        text = (r.stdout or b"").decode("utf-8", "replace") + (r.stderr or b"").decode("utf-8", "replace")
    finally:
        try:
            os.remove(tmp)
        except OSError:
            pass
    # 민감한 값 가리기
    text = text.replace(biz, "[사업자번호]").replace(acct, acct[:3] + "****" + acct[-4:])
    text = text.replace(json.dumps(pw), '"[비밀번호]"')
    for line in text.splitlines():
        if len(line) > 400:
            line = line[:400] + " …"
        print(line)
    return r.returncode


if __name__ == "__main__":
    sys.exit(main())
