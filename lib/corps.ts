/**
 * 농장을 운영하는 두 법인. 구획이 놓인 지번에 따라 입금 계좌가 정해진다.
 *
 * 계좌번호는 신청자에게 보여 주는 값이라 코드에 둔다.
 * (빠른조회에 쓰는 계좌 비밀번호·사업자번호는 운영자 PC에만 있다.)
 */
export const CORP_KEYS = ['HOJEONG', 'KJFARM'] as const

export type CorpKey = (typeof CORP_KEYS)[number]

export interface Corp {
  key: CorpKey
  /** 법인 이름 (약관·안내 문구용) */
  name: string
  /** 어드민 화면에 쓰는 짧은 이름 */
  label: string
  bank: string
  account: string
  /** 이체 화면에 나오는 예금주 표기 */
  holder: string
  /** 이 법인 땅의 지번 */
  parcels: readonly string[]
  /** 대표자명 (약관 제1조 표·푸터). null 이면 화면에 나오지 않는다 */
  ceo: string | null
  /** 사업자등록번호 ('000-00-00000'). null 이면 화면에 나오지 않는다 */
  bizNo: string | null
}

export const CORPS: Record<CorpKey, Corp> = {
  HOJEONG: {
    key: 'HOJEONG',
    name: '농업회사법인 유한회사 호정',
    label: '호정',
    bank: '농축협',
    account: '351-1404-1415-83',
    holder: '농업회사법인 유한회사 호정',
    parcels: ['112', '112-1', '112-2'],
    ceo: '이숭열',
    bizNo: '362-81-03428',
  },
  KJFARM: {
    key: 'KJFARM',
    name: '농업회사법인 주식회사 케이제이팜',
    label: '케이제이팜',
    bank: '농축협',
    account: '351-1404-1545-73',
    holder: '케이제이팜',
    parcels: ['111', '111-1', '111-2'],
    ceo: '최경정',
    bizNo: '569-81-03811',
  },
}

/**
 * 개인정보 보호책임자. 두 법인을 함께 맡는다(운영자, 2026-12-08).
 * 연락처는 따로 적지 않고 처리방침은 '전화 상담 요청'으로 받는다고 적는다(운영자, 2026-12-08).
 * null 이면 처리방침에 이름 줄이 나오지 않는다.
 */
export const PRIVACY_OFFICER: { name: string; title: string } | null = {
  name: '이숭열',
  title: '농업회사법인 유한회사 호정 대표',
}

/** 사업자 정보 한 줄. 대표자명·사업자등록번호가 없으면 법인 이름만 */
export function corpLine(corp: Corp): string {
  return [
    corp.name,
    corp.ceo ? `대표 ${corp.ceo}` : null,
    corp.bizNo ? `사업자등록번호 ${corp.bizNo}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

export function corpOfParcel(parcel: string): CorpKey {
  for (const key of CORP_KEYS) {
    if (CORPS[key].parcels.includes(parcel)) return key
  }
  throw new Error(`법인을 알 수 없는 지번: ${parcel}`)
}
