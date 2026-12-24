/**
 * 피클 요약본(content/pickle-brief.md)을 읽는다. 서버에서만 쓴다.
 * next.config.ts 의 outputFileTracingIncludes 가 이 파일을 '/admin/callbacks' 서버 함수에 함께 싣는다.
 *
 * 참고: docs/05-guide/farm-operating-guideline.md 12장
 */
import fs from 'node:fs'
import path from 'node:path'

import { stripNotes } from '@/lib/callback-text'

export const PICKLE_BRIEF_FILE = path.join(process.cwd(), 'content', 'pickle-brief.md')

/** 운영자 메모를 지운 요약본 */
export function readPickleBrief(): string {
  return stripNotes(fs.readFileSync(PICKLE_BRIEF_FILE, 'utf8'))
}
