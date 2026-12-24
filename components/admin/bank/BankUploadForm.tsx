'use client'

/**
 * 농협 거래내역 엑셀 파일 올리기. 자동 조회가 멈춘 날의 예비 수단이다.
 * 서버가 한 번에 다 처리하지 못하면(done: false) 같은 파일을 이어서 보낸다.
 */
import { useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'

import { postForm } from '@/components/admin/post'
import { Button } from '@/components/ui/button'
import { CORP_KEYS, CORPS, type CorpKey } from '@/lib/corps'

interface UploadResponse {
  corp: CorpKey
  skipped: number
  received: number
  new: number
  matched: number
  unmatched: number
  rematched: number
  done: boolean
}

interface Summary {
  corp: CorpKey
  received: number
  skipped: number
  created: number
  matched: number
  unmatched: number
  rematched: number
}

/** 같은 파일을 이어서 보내는 횟수의 한도 */
const MAX_ROUNDS = 20

/** 파일을 올린다. 서버가 다 끝낼 때까지 같은 파일을 이어서 보내고 건수를 더한다 */
async function uploadAll(
  file: File,
  corp: string
): Promise<{ total: Summary | null; done: boolean; failure: string | null }> {
  let last: UploadResponse | null = null
  let created = 0
  let matched = 0
  let unmatched = 0
  let failure: string | null = null

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const form = new FormData()
    form.set('file', file)
    form.set('corp', corp)
    const res = await postForm<UploadResponse>('/api/admin/bank/upload', form)
    if (!res.ok) {
      failure = res.message
      break
    }
    last = res.data
    created += res.data.new
    matched += res.data.matched
    unmatched += res.data.unmatched
    if (res.data.done) break
  }

  if (!last) return { total: null, done: false, failure }
  return {
    total: {
      corp: last.corp,
      received: last.received,
      skipped: last.skipped,
      created,
      matched,
      unmatched,
      rematched: last.rematched,
    },
    done: last.done && failure === null,
    failure,
  }
}

export function BankUploadForm() {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const [corp, setCorp] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [summary, setSummary] = useState<Summary | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const file = fileRef.current?.files?.[0]
    if (!file) {
      setError('파일을 골라 주세요.')
      return
    }

    setPending(true)
    setError(null)
    setSummary(null)

    const { total, done, failure } = await uploadAll(file, corp)

    setPending(false)
    if (failure) {
      setError(failure)
    } else if (!done) {
      setError('파일이 커서 다 처리하지 못했습니다. 같은 파일을 한 번 더 올려 주세요.')
    } else {
      setSummary(total)
      if (fileRef.current) fileRef.current.value = ''
    }
    // 일부만 처리됐어도 화면의 목록은 새로 받는다
    if (total) router.refresh()
  }

  return (
    <form
      onSubmit={submit}
      className="rounded-md border border-border bg-card p-4 sm:p-5"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-foreground">
          거래내역 파일
          <input
            ref={fileRef}
            type="file"
            name="file"
            accept=".xls,.xlsx,.csv,.htm,.html"
            className="mt-2 block w-full text-base text-foreground file:mr-3 file:h-10 file:rounded-md file:border file:border-border file:bg-background file:px-4 file:text-sm file:font-medium"
          />
        </label>
        <label className="block text-sm font-medium text-foreground">
          어느 계좌의 파일인가요
          <select
            name="corp"
            value={corp}
            onChange={(event) => setCorp(event.target.value)}
            className="mt-2 block h-10 w-full rounded-md border border-border bg-background px-3 text-base text-foreground"
          >
            <option value="">파일에서 알아내기</option>
            {CORP_KEYS.map((key) => (
              <option key={key} value={key}>
                {`${CORPS[key].label} (${CORPS[key].account})`}
              </option>
            ))}
          </select>
        </label>
      </div>

      <Button type="submit" disabled={pending} className="mt-4 h-11 px-5 text-base">
        {pending ? '올리는 중…' : '올리고 대조하기'}
      </Button>

      {error && (
        <p role="alert" className="mt-3 text-base leading-relaxed text-destructive">
          {error}
        </p>
      )}
      {summary && (
        <p role="status" className="mt-3 text-base leading-relaxed text-foreground">
          {`${CORPS[summary.corp].label} 계좌: 입금 ${summary.received}건을 읽었습니다. 새 입금 ${summary.created}건 중 ${summary.matched}건을 확정했고 ${summary.unmatched}건은 맞추지 못했습니다.`}
          {summary.rematched > 0 &&
            ` 앞서 못 맞춘 입금 ${summary.rematched}건도 확정했습니다.`}
          {summary.skipped > 0 && ` 읽지 못한 줄이 ${summary.skipped}개 있습니다.`}
        </p>
      )}
    </form>
  )
}
