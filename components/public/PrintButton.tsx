'use client'

import { Button } from '@/components/ui/button'

/** 계좌와 기한을 종이로 뽑아 두려는 사람을 위한 인쇄 버튼 */
export function PrintButton() {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => window.print()}
      className="h-11 px-4 text-base"
    >
      이 화면 인쇄하기
    </Button>
  )
}
