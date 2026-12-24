/**
 * 운영 가이드라인(docs/05-guide/farm-operating-guideline.md)을 읽어 테스트가 맞대어 볼 수 있게 한다.
 * 홈페이지 문장과 피클 요약본이 가이드라인과 같은지 보는 데 쓴다.
 */
import fs from 'node:fs'
import path from 'node:path'

export const GUIDELINE_FILE = path.join(
  process.cwd(),
  'docs',
  '05-guide',
  'farm-operating-guideline.md'
)

function readGuide(): string {
  return fs.readFileSync(GUIDELINE_FILE, 'utf8').replace(/\r\n/g, '\n')
}

/** '## N. 제목' 장의 본문 */
function chapter(text: string, n: number): string {
  const start = text.search(new RegExp(`^## ${n}\\. `, 'm'))
  if (start < 0) throw new Error(`가이드라인에 ${n}장이 없다`)
  const rest = text.slice(start)
  const next = rest.slice(3).search(/^## /m)
  return next < 0 ? rest : rest.slice(0, next + 3)
}

export interface GuideQa {
  q: string
  a: string
}

/** 11장 '자주 받을 질문과 답' 표의 줄 */
export function guideQa(): GuideQa[] {
  return chapter(readGuide(), 11)
    .split('\n')
    .filter((line) => line.startsWith('| ') && !line.startsWith('| 질문 |'))
    .map((line) => {
      const [q, a] = line
        .slice(2, -2)
        .split(' | ')
        .map((cell) => cell.trim())
      return { q, a }
    })
}

/**
 * 1~9장과 13장의 규칙 줄. 근거 표시(**[확정]** 등)와 그 뒤의 괄호 메모, 굵게 표시를 지운 문장.
 * 한 줄이 한 항목이다.
 */
export function guideRules(): string[] {
  const text = readGuide()
  return [1, 2, 3, 4, 5, 6, 7, 8, 9, 13]
    .map((n) => chapter(text, n))
    .join('\n')
    .split('\n')
    .filter((line) => line.startsWith('- '))
    .map((line) =>
      line
        .slice(2)
        .replace(/\s*\*\*\[[^\]]+\]\*\*.*$/, '')
        .replace(/\*\*/g, '')
        .trim()
    )
}

/** 이 문장이 가이드라인 규칙 한 줄 안에 그대로 있는가 */
export function inGuideRules(sentence: string, rules: string[] = guideRules()): boolean {
  return rules.some((rule) => rule.includes(sentence))
}
