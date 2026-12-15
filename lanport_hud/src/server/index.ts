import { HudIdentity, HudSync } from '../shared/types'

const RESOURCE = 'lanport_hud'
const RECONCILE_MS = 15000

interface Session {
  charId: number
  accountId: number | null
  identity: HudIdentity
  bank: number | null
}

interface CharacterRow {
  stateId?: string | number
  firstName?: string
  lastName?: string
  accountId?: number | string | null
  balance?: number | string | null
}

interface BalanceRow {
  id: number
  balance: number
}

/**
 * oxmysql 在本服的 JS 导出只支持回调风格（Promise 返回值拿不到结果），
 * 这里用回调包一层 Promise，并加超时兜底，避免查询报错时一直挂着。
 */
type Mysql = {
  single: (query: string, params: unknown[], cb: (row: unknown) => void) => void
  query: (query: string, params: unknown[], cb: (rows: unknown) => void) => void
}

const DB_TIMEOUT_MS = 5000

const sessions = new Map<number, Session>()

/** 事件回调里取触发者，避免依赖未声明的全局 source。 */
function eventSource(): number {
  return Number((globalThis as unknown as { source?: number }).source ?? 0)
}

function resourceExport<T>(resource: string, name: string): T | null {
  try {
    if (GetResourceState(resource) !== 'started') return null
    const mod = (exports as unknown as Record<string, Record<string, unknown>>)[resource]
    const fn = mod?.[name]
    return typeof fn === 'function' ? (fn as T) : null
  } catch {
    return null
  }
}

function mysql(): Mysql | null {
  try {
    if (GetResourceState('oxmysql') !== 'started') return null
    const mod = (exports as unknown as Record<string, unknown>).oxmysql as Mysql | undefined
    return mod && typeof mod.single === 'function' ? mod : null
  } catch {
    return null
  }
}

function fromCallback<T>(run: (done: (value: T | null) => void) => void): Promise<T | null> {
  return new Promise((resolve) => {
    let settled = false
    const done = (value: T | null) => {
      if (settled) return
      settled = true
      resolve(value ?? null)
    }

    try {
      run(done)
    } catch (error) {
      console.error(`[${RESOURCE}] db call failed: ${String(error)}`)
      done(null)
    }

    setTimeout(() => {
      if (settled) return
      settled = true
      console.error(`[${RESOURCE}] db call timed out after ${DB_TIMEOUT_MS}ms`)
      resolve(null)
    }, DB_TIMEOUT_MS)
  })
}

/** 从 ox_core 的玩家列表里取真实 charId（不信任客户端上报）。 */
function resolveCharId(source: number): number | null {
  const cached = sessions.get(source)
  if (cached) return cached.charId

  const getPlayers = resourceExport<() => Record<string, { charId?: number }> | undefined>('ox_core', 'GetPlayers')
  const players = getPlayers?.()
  if (!players || typeof players !== 'object') return null

  const player = players[String(source)]
  const charId = Number(player?.charId)
  if (!Number.isFinite(charId) || charId <= 0) return null

  return charId
}

/** 读取角色身份与 ox_core 默认账户（owner = charId, isDefault = 1）。 */
async function loadCharacter(charId: number): Promise<CharacterRow | null> {
  const db = mysql()
  if (!db) return null

  return fromCallback<CharacterRow>((done) => {
    db.single(
      `SELECT c.stateId AS stateId, c.firstName AS firstName, c.lastName AS lastName,
              a.id AS accountId, a.balance AS balance
         FROM characters c
         LEFT JOIN accounts a ON a.owner = c.charId AND a.isDefault = 1
        WHERE c.charId = ?`,
      [charId],
      (row) => done((row as CharacterRow | null) ?? null),
    )
  })
}

function sendSync(source: number): void {
  const session = sessions.get(source)
  if (!session) return

  const payload: HudSync = { identity: session.identity, bank: session.bank }
  emitNet(`${RESOURCE}:sync`, source, payload)
}

function sendBank(source: number): void {
  const session = sessions.get(source)
  if (!session) return
  emitNet(`${RESOURCE}:bank`, source, session.bank)
}

async function syncPlayer(source: number): Promise<void> {
  const charId = resolveCharId(source)
  if (!charId) return

  let row: CharacterRow | null = null
  try {
    row = await loadCharacter(charId)
  } catch (error) {
    console.error(`[${RESOURCE}] failed to load character ${charId}: ${String(error)}`)
    return
  }
  if (!row) return

  const name = [row.firstName, row.lastName].filter(Boolean).join(' ').trim()
  const accountId = row.accountId == null ? null : Number(row.accountId)
  const balance = row.balance == null ? null : Number(row.balance)

  sessions.set(source, {
    charId,
    accountId: Number.isFinite(accountId) ? accountId : null,
    identity: {
      name: name || `角色 ${charId}`,
      stateId: String(row.stateId ?? ''),
      serverId: source,
    },
    bank: Number.isFinite(balance) ? balance : null,
  })

  sendSync(source)
}

/** 账户余额变化后统一刷新（一次查询覆盖所有在线角色）。 */
async function refreshBalances(): Promise<void> {
  const db = mysql()
  if (!db || sessions.size === 0) return

  const accountIds = [...sessions.values()]
    .map((session) => session.accountId)
    .filter((id): id is number => typeof id === 'number')

  if (accountIds.length === 0) return

  const rows = await fromCallback<BalanceRow[]>((done) => {
    db.query(
      `SELECT id, balance FROM accounts WHERE id IN (${accountIds.map(() => '?').join(',')})`,
      accountIds,
      (result) => done((result as BalanceRow[] | null) ?? []),
    )
  })

  const balances = new Map<number, number>()
  for (const row of rows ?? []) balances.set(Number(row.id), Number(row.balance))

  for (const [source, session] of sessions) {
    if (session.accountId == null) continue
    const balance = balances.get(session.accountId)
    if (balance === undefined || balance === session.bank) continue

    session.bank = balance
    sendBank(source)
  }
}

// 客户端脚本加载成功的服务端证据（进服后可在服务端日志看到）
onNet(`${RESOURCE}:boot`, (version: string) => {
  const source = eventSource()
  if (source) console.log(`[${RESOURCE}] client script loaded on player ${source} (v${String(version)})`)
})

// 客户端（角色载入/重生后）请求快照
onNet(`${RESOURCE}:snapshot`, async () => {
  const source = Number(eventSource())
  if (!source) return
  await syncPlayer(source)
})

// ox_core 角色载入：source, userId, charId
on('ox:playerLoaded', (source: number) => {
  const src = Number(source)
  if (src) void syncPlayer(src)
})

on('playerDropped', () => {
  const source = Number(eventSource())
  if (source) sessions.delete(source)
})

// ox_core 账户余额变化（add/remove/转账/存取），立即刷新
for (const event of ['ox:updatedBalance', 'ox:depositedMoney', 'ox:withdrewMoney', 'ox:transferredMoney']) {
  on(event, () => {
    void refreshBalances()
  })
}

setInterval(() => {
  void refreshBalances()
}, RECONCILE_MS)

// 启动时自检：让引擎回显 manifest 里实际登记的客户端脚本与 ui_page，便于排查“脚本没加载”
const metaCount = (field: string): number => {
  const total = GetNumResourceMetadata(RESOURCE, field)
  return typeof total === 'number' && total > 0 ? total : 0
}
const metaList = (field: string): string[] => {
  const list: string[] = []
  for (let index = 0; index < metaCount(field); index += 1) {
    list.push(String(GetResourceMetadata(RESOURCE, field, index) ?? ''))
  }
  return list
}

console.log(`[${RESOURCE}] manifest check | client_scripts=${JSON.stringify(metaList('client_script'))} | server_scripts=${JSON.stringify(metaList('server_script'))} | ui_page=${JSON.stringify(metaList('ui_page'))}`)
console.log(`[${RESOURCE}] server ready (bank via ox_core accounts, reconcile ${RECONCILE_MS}ms)`)
