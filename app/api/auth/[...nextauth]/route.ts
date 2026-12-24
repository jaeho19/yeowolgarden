/**
 * 회원 로그인(카카오·구글)의 Auth.js 경로.
 * 어드민 로그인은 /api/admin/auth 에 따로 있다.
 */
import { handlers } from '@/lib/member-auth'

export const { GET, POST } = handlers
