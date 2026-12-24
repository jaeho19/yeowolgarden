import type { ResultSet } from '@libsql/client'
import type { LibSQLDatabase } from 'drizzle-orm/libsql'
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core'

import type * as schema from '@/db/schema'

/** DB를 인자로 받는 함수가 쓰는 타입. 앱의 db와 테스트용 db가 모두 여기에 맞는다. */
export type AppDb = LibSQLDatabase<typeof schema>

/** 트랜잭션 안에서 받는 tx */
export type AppTx = Parameters<Parameters<AppDb['transaction']>[0]>[0]

/** db 와 tx 어느 쪽이든 받는 타입. 읽기만 하는 함수가 쓴다. */
export type DbReader = BaseSQLiteDatabase<'async', ResultSet, typeof schema>
