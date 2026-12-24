/**
 * API Route 공통: 본문 검증, 오류를 응답으로 바꾸기.
 * 응답 모양은 { error: { code, message, ... } } 이다.
 */
import { NextResponse } from 'next/server'
import type { z } from 'zod'

import { DomainError, ERRORS, type ErrorCode } from '@/lib/errors'
import { fieldErrors } from '@/lib/schemas/application'

export function errorJson(
  code: ErrorCode,
  message: string = ERRORS[code].message,
  extra: Record<string, unknown> = {}
): NextResponse {
  return NextResponse.json(
    { error: { code, message, ...extra } },
    { status: ERRORS[code].status }
  )
}

/** 잡은 오류를 응답으로 바꾼다. 모르는 오류는 내용을 숨기고 500을 준다 */
export function errorResponse(error: unknown): NextResponse {
  if (error instanceof DomainError) return errorJson(error.code, error.message)
  console.error('[api]', error)
  return errorJson('INTERNAL_ERROR')
}

/** JSON 본문을 읽어 스키마로 검증한다. 틀리면 400 응답을 돌려준다 */
export async function parseBody<T extends z.ZodType>(
  req: Request,
  schema: T
): Promise<z.infer<T> | NextResponse> {
  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    return errorJson('VALIDATION_FAILED', '잘못된 요청 형식입니다.')
  }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) {
    return errorJson('VALIDATION_FAILED', undefined, {
      fields: fieldErrors(parsed.error.issues),
    })
  }
  return parsed.data
}
