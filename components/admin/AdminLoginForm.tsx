'use client'

import { useActionState } from 'react'

import { adminLogin, type AdminLoginState } from '@/app/admin/actions'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const INITIAL: AdminLoginState = { error: null, id: '' }

export function AdminLoginForm({ callbackUrl }: { callbackUrl: string }) {
  const [state, formAction, pending] = useActionState(adminLogin, INITIAL)

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="callbackUrl" value={callbackUrl} />

      <div>
        <Label htmlFor="admin-id" className="mb-1.5 block text-sm font-medium">
          관리자 ID
        </Label>
        <Input
          id="admin-id"
          name="id"
          type="text"
          autoComplete="username"
          enterKeyHint="next"
          required
          defaultValue={state.id}
        />
      </div>

      <div>
        <Label htmlFor="admin-pw" className="mb-1.5 block text-sm font-medium">
          비밀번호
        </Label>
        <Input
          id="admin-pw"
          name="password"
          type="password"
          autoComplete="current-password"
          enterKeyHint="go"
          required
        />
      </div>

      {state.error && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}

      <Button type="submit" size="lg" disabled={pending} className="w-full">
        {pending ? '로그인 중...' : '로그인'}
      </Button>
    </form>
  )
}
