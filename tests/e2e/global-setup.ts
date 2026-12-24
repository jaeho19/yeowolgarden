import { openDevDb, prepareE2e, restoreE2e } from './helpers'

/** 테스트 앞뒤로 개발용 DB를 준비하고 되돌린다. 돌려주는 함수가 끝날 때 불린다 */
export default async function globalSetup() {
  const client = openDevDb()
  await prepareE2e(client)
  client.close()

  return async () => {
    const after = openDevDb()
    await restoreE2e(after)
    after.close()
  }
}
