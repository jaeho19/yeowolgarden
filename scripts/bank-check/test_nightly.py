# -*- coding: utf-8 -*-
"""nightly.py 의 단위 테스트. 은행에도 홈페이지에도 접속하지 않는다.

실행: python -m unittest discover -s scripts/bank-check -p "test_*.py"
"""
import datetime as dt
import json
import os
import unittest

import nightly

HERE = os.path.dirname(os.path.abspath(__file__))

# 빠른조회 거래내역 화면의 표 머리글 (2026-12-07 실제 조회로 확인).
# 시각 열이 따로 없고 '거래일자' 칸에 날짜와 시각이 함께 있다
HEADS = [
    "구분",
    "거래일자",
    "출금금액(원)",
    "입금금액(원)",
    "거래후잔액(원)",
    "거래내용",
    "거래기록사항",
    "거래점",
]
DEPOSIT = ["1", "2027/02/01 12:34:39", "", "100,000", "1,234,567", "타행이체", "홍길동27", "부천"]


def table(*rows, heads=None):
    return {"heads": heads or HEADS, "rows": [list(r) for r in rows]}


def marks(**over):
    base = {
        "STAGE": ["typed", "clicked", "done"],
        "PERIOD": "1주일",
        "DIALOGS": [],
        "TABLE": table(DEPOSIT),
        "MORE": False,
    }
    base.update(over)
    return base


class RowKeyTest(unittest.TestCase):
    def test_same_as_server(self):
        # 서버의 tests/unit/bank-row-key.test.ts 가 같은 시험값을 쓴다
        with open(os.path.join(HERE, "row-key-vectors.json"), encoding="utf-8") as f:
            vectors = json.load(f)
        self.assertGreater(len(vectors), 0)
        for v in vectors:
            self.assertEqual(
                nightly.row_key(
                    v["corp"], v["txAt"], v["amountKrw"], v["depositor"], v["balanceKrw"]
                ),
                v["rowKey"],
            )

    def test_ignores_spaces_around_depositor(self):
        a = nightly.row_key("HOJEONG", "2027-02-01T12:34:39+09:00", 100000, " 홍길동27 ", 1)
        b = nightly.row_key("HOJEONG", "2027-02-01T12:34:39+09:00", 100000, "홍길동27", 1)
        self.assertEqual(a, b)


class ParseRowsTest(unittest.TestCase):
    def test_reads_deposit_rows_by_header_name(self):
        self.assertEqual(
            nightly.parse_rows(table(DEPOSIT)),
            [
                {
                    "txAt": "2027-02-01T12:34:39+09:00",
                    "amountKrw": 100000,
                    "depositor": "홍길동27",
                    "bankMemo": "타행이체",
                    "balanceKrw": 1234567,
                }
            ],
        )

    def test_column_order_does_not_matter(self):
        rows = nightly.parse_rows(
            table(
                ["김영희88", "500,000", "100,000", "2027-02-02 09:00:05"],
                heads=["거래기록사항", "잔액", "입금액", "거래일시"],
            )
        )
        self.assertEqual(
            rows,
            [
                {
                    "txAt": "2027-02-02T09:00:05+09:00",
                    "amountKrw": 100000,
                    "depositor": "김영희88",
                    "bankMemo": None,
                    "balanceKrw": 500000,
                }
            ],
        )

    def test_date_and_time_in_separate_columns(self):
        rows = nightly.parse_rows(
            table(
                ["2027/02/01", "12:34:39", "100,000", "200,000", "홍길동27"],
                heads=["거래일자", "거래시간", "입금금액", "거래후잔액", "거래기록사항"],
            )
        )
        self.assertEqual(rows[0]["txAt"], "2027-02-01T12:34:39+09:00")

    def test_date_time_in_one_column_named_datetime(self):
        rows = nightly.parse_rows(
            table(
                ["2027.02.01 12:34:39", "100,000", "200,000", "홍길동27"],
                heads=["거래일시", "입금금액", "거래후잔액", "거래기록사항"],
            )
        )
        self.assertEqual(rows[0]["txAt"], "2027-02-01T12:34:39+09:00")

    def test_skips_withdrawals_and_message_rows(self):
        rows = nightly.parse_rows(
            table(
                ["1", "2027/02/01 09:00:00", "50,000", "", "900,000", "인터넷뱅킹", "비료구입", ""],
                DEPOSIT,
                ["조회된 거래내역이 없습니다."],
                ["합계", "", "50,000", "100,000", "", "", "", ""],
            )
        )
        self.assertEqual([r["depositor"] for r in rows], ["홍길동27"])

    def test_empty_depositor_is_kept(self):
        rows = nightly.parse_rows(
            table(["1", "2027/02/01 03:00:00", "", "12", "1,000,012", "예금이자", "", ""])
        )
        self.assertEqual(rows[0]["depositor"], "")
        self.assertEqual(rows[0]["amountKrw"], 12)

    def test_no_rows_is_zero_deposits(self):
        self.assertEqual(nightly.parse_rows(table()), [])

    def test_unreadable_deposit_row_fails_the_whole_table(self):
        # 입금 줄을 빠뜨린 채 '반영됨'으로 보고하면 안 된다
        # 시각이 없다
        with self.assertRaises(ValueError):
            nightly.parse_rows(
                table(["1", "2027/02/01", "", "100,000", "1,234,567", "타행이체", "홍길동27", ""])
            )
        # 잔액을 읽을 수 없다
        with self.assertRaises(ValueError):
            nightly.parse_rows(
                table(["1", "2027/02/01 12:34:39", "", "100,000", "?", "타행이체", "홍길동27", ""])
            )

    def test_missing_column_fails(self):
        with self.assertRaises(ValueError):
            nightly.parse_rows(table(heads=["거래일자", "입금금액", "거래기록사항"]))
        with self.assertRaises(ValueError):
            nightly.parse_rows(table(heads=["입금금액", "거래후잔액", "거래기록사항"]))
        with self.assertRaises(ValueError):
            nightly.parse_rows(table(heads=["이름", "금액"]))


class ParseOutputTest(unittest.TestCase):
    def test_collects_marks(self):
        text = "\n".join(
            [
                "some noise",
                '@@STAGE "typed" @@',
                '@@PERIOD "1주일" @@',
                '[log] @@STAGE "clicked" @@',
                "@@DIALOGS [] @@",
                '@@TABLE {"heads": ["거래일시"], "rows": []} @@',
                "@@MORE false @@",
                '@@STAGE "done" @@',
                "@@BROKEN {not json @@",
            ]
        )
        got = nightly.parse_output(text)
        self.assertEqual(got["STAGE"], ["typed", "clicked", "done"])
        self.assertEqual(got["PERIOD"], "1주일")
        self.assertEqual(got["DIALOGS"], [])
        self.assertEqual(got["TABLE"], {"heads": ["거래일시"], "rows": []})
        self.assertIs(got["MORE"], False)
        self.assertNotIn("BROKEN", got)

    def test_empty_output(self):
        self.assertEqual(nightly.parse_output(""), {"STAGE": []})


class InterpretTest(unittest.TestCase):
    def failure(self, **over):
        with self.assertRaises(nightly.FetchError) as caught:
            nightly.interpret(marks(**over))
        return caught.exception

    def test_ok(self):
        rows = nightly.interpret(marks())
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["depositor"], "홍길동27")

    def test_zero_rows_is_ok(self):
        self.assertEqual(nightly.interpret(marks(TABLE=table())), [])

    def test_input_mismatch_is_before_query_and_worth_one_retry(self):
        error = self.failure(STAGE=["input-mismatch"])
        self.assertFalse(error.queried)
        self.assertTrue(error.retryable)

    def test_period_not_found_is_before_query(self):
        error = self.failure(STAGE=[], PERIOD=None)
        self.assertFalse(error.queried)
        self.assertFalse(error.retryable)
        self.assertIn("기간", error.reason)

    def test_nothing_ran_is_before_query(self):
        error = self.failure(STAGE=[])
        self.assertFalse(error.queried)

    def test_dialog_after_query_is_a_bank_error(self):
        error = self.failure(DIALOGS=["비밀번호 오류입니다. 계좌 3511404141583"])
        self.assertTrue(error.queried)
        self.assertFalse(error.retryable)
        self.assertIn("은행 알림", error.reason)
        self.assertNotIn("3511404141583", error.reason)

    def test_missing_table_after_query(self):
        self.assertTrue(self.failure(TABLE=None).queried)

    def test_more_pages_after_query(self):
        error = self.failure(MORE=True)
        self.assertTrue(error.queried)

    def test_unreadable_table_after_query(self):
        error = self.failure(TABLE=table(heads=["이름", "금액"]))
        self.assertTrue(error.queried)


class PayloadTest(unittest.TestCase):
    AT = dt.datetime(2027, 2, 1, 21, 0, 41, tzinfo=nightly.KST)

    def test_payload_has_fingerprint_and_no_balance(self):
        rows = nightly.parse_rows(table(DEPOSIT))
        payload = nightly.build_payload("HOJEONG", rows, self.AT)
        self.assertEqual(payload["account"], "HOJEONG")
        self.assertEqual(payload["status"], "OK")
        self.assertEqual(payload["fetchedAt"], "2027-02-01T21:00:41+09:00")
        self.assertEqual(
            payload["rows"],
            [
                {
                    "txAt": "2027-02-01T12:34:39+09:00",
                    "amountKrw": 100000,
                    "depositor": "홍길동27",
                    "bankMemo": "타행이체",
                    # scripts/bank-check/row-key-vectors.json 의 첫 줄
                    "rowKey": "915104c4457e04e89147f032aaf715895de209a2fa1ff60c08976b88a9dace78",
                }
            ],
        )
        self.assertNotIn("1234567", json.dumps(payload))

    def test_zero_rows_is_still_ok(self):
        payload = nightly.build_payload("KJFARM", [], self.AT)
        self.assertEqual(payload["status"], "OK")
        self.assertEqual(payload["rows"], [])

    def test_failure_payload(self):
        payload = nightly.failure_payload("KJFARM", "조회 결과 표를 찾지 못함", self.AT)
        self.assertEqual(
            payload,
            {
                "account": "KJFARM",
                "status": "FAILED",
                "fetchedAt": "2027-02-01T21:00:41+09:00",
                "reason": "조회 결과 표를 찾지 못함",
                "rows": [],
            },
        )

    def test_failure_reason_is_cut_to_200(self):
        payload = nightly.failure_payload("KJFARM", "가" * 300, self.AT)
        self.assertEqual(len(payload["reason"]), 200)


class StateTest(unittest.TestCase):
    def test_blocked_only_on_the_same_day(self):
        state = {"HOJEONG": {"date": "2027-02-01", "reason": "은행 알림"}}
        self.assertTrue(nightly.blocked_today(state, "HOJEONG", "2027-02-01"))
        self.assertFalse(nightly.blocked_today(state, "HOJEONG", "2027-02-02"))
        self.assertFalse(nightly.blocked_today(state, "KJFARM", "2027-02-01"))
        self.assertFalse(nightly.blocked_today({}, "HOJEONG", "2027-02-01"))


class MaskTest(unittest.TestCase):
    def test_hides_secrets_and_long_numbers(self):
        text = nightly.mask("계좌 3511404141583 비밀번호 1234 번호 1234567890", ["1234"])
        self.assertNotIn("3511404141583", text)
        self.assertNotIn("1234567890", text)
        self.assertNotIn("1234", text)

    def test_account_values_checks_format(self):
        env = {"HOJEONG_ACCOUNT": "3511404141583", "HOJEONG_PASSWORD": "12", "HOJEONG_BIZNO": "1"}
        with self.assertRaises(ValueError) as caught:
            nightly.account_values(env, "HOJEONG")
        # 오류 문장에 값이 들어가지 않는다
        self.assertNotIn("3511404141583", str(caught.exception))


if __name__ == "__main__":
    unittest.main()
