/**
 * 입금 수신 주소의 전용 열쇠 확인. 운영자 PC의 스크립트만 이 열쇠를 안다.
 * 열쇠는 Netlify 환경변수(BANK_INGEST_TOKEN)와 운영자 PC의 bank.env 에만 둔다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 7.1, 12장
 */
import { createHash, timingSafeEqual } from 'node:crypto'

/** 이보다 짧은 열쇠는 설정하지 않은 것으로 본다 */
export const MIN_TOKEN_LENGTH = 32

const PREFIX = 'Bearer '

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest()
}

/**
 * `Authorization: Bearer <열쇠>` 가 맞는지 본다.
 * 글자 수가 달라도 같은 시간이 걸리도록 해시끼리 고정 시간으로 비교한다.
 */
export function isIngestAuthorized(
  header: string | null,
  expected: string | undefined
): boolean {
  if (!expected || expected.length < MIN_TOKEN_LENGTH) return false
  if (!header || !header.startsWith(PREFIX)) return false
  return timingSafeEqual(digest(header.slice(PREFIX.length)), digest(expected))
}
