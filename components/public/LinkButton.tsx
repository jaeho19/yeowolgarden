import Link from 'next/link'
import type { ComponentProps } from 'react'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type LinkProps = ComponentProps<typeof Link>
type Variant =
  | 'default'
  | 'outline'
  | 'secondary'
  | 'ghost'
  | 'destructive'
  | 'link'
type Size = 'default' | 'xs' | 'sm' | 'lg' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg'

interface LinkButtonProps extends LinkProps {
  variant?: Variant
  size?: Size
}

/**
 * 손가락으로 누르기 쉬운 높이. 공개 화면은 어르신이 휴대폰으로 누른다(8단계 사용성 점검).
 * 글자 버튼은 44px(h-11) 이상, 큰 버튼은 48px(h-12). className 으로 더 키울 수 있다.
 */
const TOUCH_SIZE: Partial<Record<Size, string>> = {
  default: 'h-11 px-4 text-base',
  sm: 'h-11 px-4 text-sm',
  lg: 'h-12 px-5 text-base',
}

/**
 * shadcn base-nova Button이 asChild를 지원하지 않으므로,
 * Link에 buttonVariants 클래스를 직접 적용하는 헬퍼.
 *
 * 사용:
 *   <LinkButton href="/apply" size="lg">신청하기</LinkButton>
 */
export function LinkButton({
  variant = 'default',
  size = 'default',
  className,
  children,
  ...props
}: LinkButtonProps) {
  return (
    <Link
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), TOUCH_SIZE[size], className)}
      {...props}
    >
      {children}
    </Link>
  )
}
