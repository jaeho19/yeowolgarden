'use client'

/**
 * 오늘 요청문: [오늘 요청문 복사] → 피클 앱에 붙여 넣기 → [발신함으로 표시].
 * 발신함으로 표시는 복사한 글에 든 요청만 보낸다(화면을 연 뒤에 온 요청은 들어가지 않는다).
 * 클립보드를 쓸 수 없으면 글 상자를 열어 손으로 복사하게 한다.
 * 요청문에는 이름과 번호가 들어 있다. 저장하지 않고 이 화면에서만 보여 준다.
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'

import { postJson } from '@/components/admin/post'
import { Button } from '@/components/ui/button'

interface Props {
  text: string
  /** 요청문에 든 요청 */
  ids: string[]
  /** 요약본에 남은 [미정] 수 */
  undecided: number
}

type CopyState = 'idle' | 'copied' | 'manual'

export function RequestTextPanel({ text, ids, undecided }: Props) {
  const router = useRouter()
  const [copy, setCopy] = useState<CopyState>('idle')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function copyText() {
    setError(null)
    setMessage(null)
    try {
      await navigator.clipboard.writeText(text)
      setCopy('copied')
    } catch {
      setCopy('manual')
    }
  }

  async function markCalled() {
    if (
      !window.confirm(
        `${ids.length}명을 발신함으로 표시할까요? 전화를 건 횟수가 한 번 올라갑니다.`
      )
    ) {
      return
    }
    setBusy(true)
    setError(null)
    const res = await postJson<{ marked: number; skipped: number }>(
      '/api/admin/callback-requests/mark-called',
      { ids }
    )
    setBusy(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    const { marked, skipped } = res.data
    setMessage(
      skipped > 0
        ? `${marked}명을 발신함으로 표시했습니다. ${skipped}명은 오늘 이미 표시했거나 처리돼서 건너뛰었습니다.`
        : `${marked}명을 발신함으로 표시했습니다. 통화가 끝나면 아래에서 결과를 표시해 주세요.`
    )
    setCopy('idle')
    router.refresh()
  }

  return (
    <div className="rounded-md border border-border bg-card p-4 sm:p-5">
      <p className="text-lg font-semibold text-foreground">{`오늘 걸 사람 ${ids.length}명`}</p>

      {undecided > 0 && (
        <p className="mt-3 rounded-md border border-amber-500 bg-amber-50 p-3 text-sm leading-relaxed text-amber-900">
          {`요약본에 아직 정하지 않은 항목이 ${undecided}개 있습니다. 이 항목을 물으면 피클이 "확인해서 다시 전화드리겠습니다"라고 답합니다. 정해지면 운영 가이드라인과 요약본(content/pickle-brief.md)을 고칩니다.`}
        </p>
      )}

      {ids.length === 0 ? (
        <p className="mt-3 text-base text-muted-foreground">오늘 걸 사람이 없습니다.</p>
      ) : (
        <>
          <p className="mt-3 text-base leading-relaxed text-foreground">
            복사해서 피클 앱에 붙여 넣은 뒤 [발신함으로 표시]를 눌러 주세요. 붙여 넣기 전에
            미리 보기에서 &lsquo;문의 내용&rsquo;에 이상한 부탁이 없는지 한 번 봐 주세요.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button type="button" onClick={() => void copyText()} className="h-12 px-5 text-base">
              오늘 요청문 복사
            </Button>
            {copy !== 'idle' && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => void markCalled()}
                className="h-12 px-5 text-base"
              >
                발신함으로 표시
              </Button>
            )}
          </div>
          {copy === 'copied' && (
            <p role="status" className="mt-3 text-base text-brand-700">
              복사했습니다. 피클 앱에 붙여 넣어 주세요.
            </p>
          )}
          {copy === 'manual' && (
            <div className="mt-3">
              <p role="status" className="text-base text-foreground">
                자동으로 복사하지 못했습니다. 아래 글을 길게 눌러 모두 선택한 뒤 복사해 주세요.
              </p>
              <textarea
                readOnly
                value={text}
                onFocus={(event) => event.currentTarget.select()}
                aria-label="오늘 요청문"
                className="mt-2 h-64 w-full rounded-md border border-border bg-background p-3 font-mono text-sm"
              />
            </div>
          )}
        </>
      )}

      {message && (
        <p role="status" className="mt-3 text-base text-brand-700">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-base text-destructive">
          {error}
        </p>
      )}

      <details className="mt-4">
        <summary className="cursor-pointer text-base font-medium text-foreground">
          요청문 미리 보기
        </summary>
        <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-muted/40 p-3 text-sm leading-relaxed text-foreground">
          {text}
        </pre>
      </details>
    </div>
  )
}
