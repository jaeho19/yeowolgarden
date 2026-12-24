/**
 * 어드민 API를 부른다. 실패하면 서버가 준 문장을 돌려준다.
 */
export type PostResult<T> = { ok: true; data: T } | { ok: false; message: string }

const FALLBACK = '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.'

async function send<T>(url: string, init: RequestInit): Promise<PostResult<T>> {
  try {
    const res = await fetch(url, init)
    const body = (await res.json().catch(() => null)) as
      | (T & { error?: { message?: string } })
      | null
    if (!res.ok || body === null) {
      return { ok: false, message: body?.error?.message ?? FALLBACK }
    }
    return { ok: true, data: body }
  } catch {
    return { ok: false, message: FALLBACK }
  }
}

function jsonInit(method: 'POST' | 'PATCH', body?: unknown): RequestInit {
  if (body === undefined) return { method }
  return {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }
}

/** JSON 본문으로 보낸다. 본문이 없으면 비워 보낸다 */
export function postJson<T>(url: string, body?: unknown): Promise<PostResult<T>> {
  return send<T>(url, jsonInit('POST', body))
}

/** JSON 본문으로 일부를 고친다 */
export function patchJson<T>(url: string, body: unknown): Promise<PostResult<T>> {
  return send<T>(url, jsonInit('PATCH', body))
}

/** 파일이 든 폼을 보낸다 */
export function postForm<T>(url: string, form: FormData): Promise<PostResult<T>> {
  return send<T>(url, { method: 'POST', body: form })
}
