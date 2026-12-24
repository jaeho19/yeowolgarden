/**
 * 입금 한 줄을 신청과 맞춘다. DB를 모르는 순수 함수다.
 *
 * 후보는 입금 대기 상태인 신청이다 (기한이 지났어도 해제 전이면 후보다).
 *   1. 입금자명에서 공백·괄호·기호를 지우고 이름과 끝자리 숫자로 나눈다
 *   2. 숫자가 있으면 그 번호 구획의 입금 대기 신청을 이름으로 확인한다
 *   3. 숫자가 없거나 2에서 못 찾으면 이름이 같은 입금 대기 신청이 1건일 때만 맞춘다
 *   4. 금액이 다르면 확정하지 않는다
 *   5. 후보가 없으면 해제됐거나 이미 확정된 신청과 이름이 같은지 알려 준다
 *   6. 은행이 잘라 찍은 입금자명은 '이름+구획번호'의 앞부분과 같고 4자 이상이면 인정한다
 * 구획이 다른 법인 것이면 자동으로 확정하지 않는다 (WRONG_ACCOUNT).
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 7.2
 */
import type { CorpKey } from '@/lib/corps'
import type { BankMatchReason } from '@/lib/schemas/bank'

/** 대조에 쓰는 신청. 취소된 신청은 넣지 않는다 */
export interface MatchApplication {
  id: string
  status: 'PENDING_PAYMENT' | 'CONFIRMED' | 'RELEASED'
  plotNumber: number
  /** 구획이 속한 법인 */
  corp: CorpKey
  applicantName: string
  /** 신청자가 적은 실제 입금자명 */
  altDepositorName: string | null
  /** 안내한 입금자명 (이름 + 구획번호) */
  depositorName: string
  amountKrw: number
}

export interface Deposit {
  /** 어느 계좌에 들어왔나 */
  corp: CorpKey
  amountKrw: number
  /** 거래기록사항 원문 */
  depositor: string
}

export type MatchResult =
  | { status: 'MATCHED'; applicationId: string }
  | { status: 'WRONG_ACCOUNT'; applicationId: string }
  | { status: 'UNMATCHED'; reason: BankMatchReason; applicationId: string | null }

export interface DepositorParts {
  /** 공백·괄호·기호를 지운 전체 */
  full: string
  /** 끝자리 숫자를 뗀 이름 */
  name: string
  /** 끝자리 숫자. 없으면 null */
  number: number | null
}

/** 잘린 입금자명을 앞부분 일치로 인정하는 최소 글자 수 */
const MIN_PREFIX_LENGTH = 4

/** 한글·영문·숫자만 남기고 영문은 대문자로 맞춘다. 전각 문자는 반각으로 바꾼다 */
function clean(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(/[^가-힣a-zA-Z0-9]/g, '')
    .toUpperCase()
}

export function splitDepositor(raw: string): DepositorParts {
  const full = clean(raw)
  const match = /^(.*?)(\d+)$/.exec(full)
  if (!match) return { full, name: full, number: null }
  return { full, name: match[1], number: Number(match[2]) }
}

/** 이 신청의 입금으로 볼 이름들: 신청자 이름, 실제 입금자명(전체와 숫자를 뗀 것) */
function namesOf(app: MatchApplication): Set<string> {
  const names = new Set<string>([clean(app.applicantName)])
  if (app.altDepositorName) {
    const alt = splitDepositor(app.altDepositorName)
    names.add(alt.full)
    names.add(alt.name)
  }
  names.delete('')
  return names
}

type Hit = 'EXACT' | 'PREFIX'

function hitOf(app: MatchApplication, dep: DepositorParts): Hit | null {
  const names = namesOf(app)
  if (names.has(dep.full) || names.has(dep.name)) return 'EXACT'

  const guided = clean(app.depositorName)
  const truncated =
    dep.full.length >= MIN_PREFIX_LENGTH &&
    dep.full.length < guided.length &&
    guided.startsWith(dep.full)
  return truncated ? 'PREFIX' : null
}

/** 이름이 맞는 신청들. 정확히 같은 것이 있으면 그것만, 없으면 앞부분이 같은 것 */
function nameHits(
  apps: readonly MatchApplication[],
  dep: DepositorParts
): MatchApplication[] {
  const exact: MatchApplication[] = []
  const prefix: MatchApplication[] = []
  for (const app of apps) {
    const hit = hitOf(app, dep)
    if (hit === 'EXACT') exact.push(app)
    else if (hit === 'PREFIX') prefix.push(app)
  }
  return exact.length > 0 ? exact : prefix
}

/** 번호가 가리키는 구획의 신청 중 이름까지 맞는 것 */
function byNumber(
  apps: readonly MatchApplication[],
  dep: DepositorParts
): MatchApplication | null {
  if (dep.number === null) return null
  return (
    apps.find(
      (app) => app.plotNumber === dep.number && hitOf(app, dep) === 'EXACT'
    ) ?? null
  )
}

/** 번호까지 맞는 신청이 있으면 그것, 없으면 이름이 맞는 신청들 */
function hitsOf(
  apps: readonly MatchApplication[],
  dep: DepositorParts
): MatchApplication[] {
  const numbered = byNumber(apps, dep)
  return numbered ? [numbered] : nameHits(apps, dep)
}

function unmatched(
  reason: BankMatchReason,
  applicationId: string | null
): MatchResult {
  return { status: 'UNMATCHED', reason, applicationId }
}

const only = (list: MatchApplication[]): string | null =>
  list.length === 1 ? list[0].id : null

export function matchDeposit(
  deposit: Deposit,
  apps: readonly MatchApplication[]
): MatchResult {
  const dep = splitDepositor(deposit.depositor)
  const pending = apps.filter((app) => app.status === 'PENDING_PAYMENT')
  const confirmed = apps.filter((app) => app.status === 'CONFIRMED')
  const released = apps.filter((app) => app.status === 'RELEASED')

  // 2. 번호가 있으면 그 구획의 입금 대기 신청
  let candidate = byNumber(pending, dep)

  if (!candidate) {
    // 같은 번호·같은 이름의 신청이 이미 확정돼 있으면 한 번 더 보낸 입금이다.
    // 이름만 같은 다른 사람의 신청으로 넘기지 않는다
    const again = byNumber(confirmed, dep)
    if (again) return unmatched('ALREADY_CONFIRMED', again.id)

    // 3. 이름으로 찾는다. 이 계좌의 법인 것을 먼저 본다
    const hits = nameHits(pending, dep)
    const here = hits.filter((app) => app.corp === deposit.corp)
    const pool = here.length > 0 ? here : hits
    if (pool.length > 1) return unmatched('AMBIGUOUS', null)
    candidate = pool[0] ?? null
  }

  if (candidate) {
    // 4. 금액이 다르면 확정하지 않는다
    if (deposit.amountKrw !== candidate.amountKrw) {
      return unmatched('AMOUNT_MISMATCH', candidate.id)
    }
    if (candidate.corp !== deposit.corp) {
      return { status: 'WRONG_ACCOUNT', applicationId: candidate.id }
    }
    return { status: 'MATCHED', applicationId: candidate.id }
  }

  // 5. 후보가 없다. 해제됐거나 이미 확정된 신청이면 운영자가 알아보게 한다
  const gone = hitsOf(released, dep)
  if (gone.length > 0) return unmatched('ALREADY_RELEASED', only(gone))
  const paid = hitsOf(confirmed, dep)
  if (paid.length > 0) return unmatched('ALREADY_CONFIRMED', only(paid))
  return unmatched('NO_CANDIDATE', null)
}

/**
 * 어드민 화면에 보여 줄 추정 후보. 입금 대기, 해제, 확정 순이다.
 * 금액과 법인은 따지지 않는다 (운영자가 보고 고른다).
 */
export function candidatesFor(
  deposit: Deposit,
  apps: readonly MatchApplication[]
): MatchApplication[] {
  const dep = splitDepositor(deposit.depositor)
  const order = ['PENDING_PAYMENT', 'RELEASED', 'CONFIRMED'] as const
  return order.flatMap((status) =>
    hitsOf(
      apps.filter((app) => app.status === status),
      dep
    )
  )
}
