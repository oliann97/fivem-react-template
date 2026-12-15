import {
  DEFAULT_MONEY,
  DEFAULT_VEHICLE,
  DEFAULT_VITALS,
  DEFAULT_VOICE,
  HudPatch,
  HudState,
  HudSync,
  HudVehicle,
  HudVitals,
  HudVoice,
} from '../shared/types'

const RESOURCE = 'lanport_hud'
const VERSION = '1.1.0'
const TICK_MS = 100
const STATUS_KEYS = ['hunger', 'thirst', 'stress'] as const
type StatusKey = (typeof STATUS_KEYS)[number]

console.log(`[${RESOURCE}] client script loaded v${VERSION}`)

// NUI 回调必须最先注册：后面任何初始化（exports/onNet/定时器）抛错都不能影响它
try {
  console.log(`[${RESOURCE}] registering nui callback: ready`)
  RegisterNuiCallback('ready', (_data: unknown, cb: (response: unknown) => void) => {
    console.log(`[${RESOURCE}] NUI ready callback hit`)
    pushAll()
    cb({ ok: true })
  })
  console.log(`[${RESOURCE}] nui callback registered: ready`)
} catch (error) {
  console.error(`[${RESOURCE}] failed to register nui callback ready: ${String(error)}`)
}

/** tgiann-voice 客户端导出（只用到电台说话状态）。 */
type IsRadioTalking = () => boolean
/** ox_inventory 客户端导出（现金 = money 物品数量）。 */
type GetItemCount = (item: string) => number
/** ox_core 客户端 CallPlayer：调用玩家对象的公开方法，如 getStatuses。 */
type CallPlayer = (method: string, ...args: unknown[]) => unknown

const state: HudState = {
  visible: true,
  identity: null,
  money: { ...DEFAULT_MONEY },
  vitals: { ...DEFAULT_VITALS },
  voice: { ...DEFAULT_VOICE },
  vehicle: { ...DEFAULT_VEHICLE },
}

/** 已下发给 NUI 的区块快照，用于去重，避免无变化也发消息。 */
const sent: Partial<Record<keyof HudPatch, string>> = {}
const statuses: Partial<Record<StatusKey, number>> = {}

let cashDirty = true
let lastCashRead = 0
let voiceCheckedAt = 0
let voiceAvailable = false
let statusCheckedAt = 0
let lastFullPush = 0
const STATUS_POLL_MS = 1000
const FULL_PUSH_MS = 2000
let syncAttempts = 0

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

function push(patch: HudPatch, force = false): void {
  const changed: Record<string, unknown> = {}
  for (const key of Object.keys(patch) as (keyof HudPatch)[]) {
    const value = patch[key]
    if (value === undefined) continue
    const json = JSON.stringify(value)
    if (!force && sent[key] === json) continue
    sent[key] = json
    changed[key] = value
  }

  if (Object.keys(changed).length === 0) return
  SendNuiMessage(JSON.stringify({ type: 'hud:patch', data: changed }))
}

function pushVisibility(): void {
  SendNuiMessage(JSON.stringify({ type: 'hud:visible', data: state.visible }))
}

/** 整包重发：NUI 可能在客户端首次推送之后才加载完成，靠它兜底。 */
function pushAll(): void {
  pushVisibility()
  push(
    {
      identity: state.identity,
      money: state.money,
      vitals: state.vitals,
      voice: state.voice,
      vehicle: state.vehicle,
    },
    true,
  )
}

/**
 * ox_core 没有给其它资源暴露 status 的复制 statebag，也没有可安全监听的 net 事件：
 * 状态值只存在于 ox_core 客户端的 PlayerSingleton 私有字段里，官方对外入口是
 * exports.ox_core:CallPlayer('getStatuses')。这里按 1s 轮询（与 ox_core 自身
 * UpdateStatuses 的 1s 节拍一致），并且只在 HUD 可见、角色已载入时读取。
 */
function readStatuses(): void {
  const callPlayer = resourceExport<CallPlayer>('ox_core', 'CallPlayer')
  const values = callPlayer?.('getStatuses')

  if (!values || typeof values !== 'object') {
    for (const key of STATUS_KEYS) delete statuses[key]
    return
  }

  const bag = values as Record<string, unknown>
  for (const key of STATUS_KEYS) {
    const value = bag[key]
    if (typeof value === 'number' && Number.isFinite(value)) statuses[key] = value
    else delete statuses[key]
  }
}

function clearCharacter(): void {
  state.identity = null
  state.money = { ...DEFAULT_MONEY }
  state.vitals = { ...DEFAULT_VITALS }
  for (const key of STATUS_KEYS) delete statuses[key]
}

function readCash(force = false): number | null {
  const now = GetGameTimer()
  if (!force && !cashDirty && now - lastCashRead < 5000) return state.money.cash

  cashDirty = false
  lastCashRead = now

  const getItemCount = resourceExport<GetItemCount>('ox_inventory', 'GetItemCount')
  const cash = getItemCount ? Number(getItemCount('money')) : NaN
  return Number.isFinite(cash) ? cash : null
}

function readVoice(): HudVoice {
  const now = GetGameTimer()
  if (now - voiceCheckedAt > 3000) {
    voiceCheckedAt = now
    voiceAvailable = GetResourceState('tgiann-voice') === 'started'
  }

  if (!voiceAvailable) return { ...DEFAULT_VOICE }

  const bag = LocalPlayer.state as unknown as Record<string, unknown>
  const proximity = bag['proximity'] as { distance?: number; mode?: string } | undefined
  const radioChannel = bag['radioChannel'] as number | undefined
  const isRadioTalking = resourceExport<IsRadioTalking>('tgiann-voice', 'isRadioTalking')

  return {
    available: true,
    mode: typeof proximity?.mode === 'string' ? proximity.mode : DEFAULT_VOICE.mode,
    distance: typeof proximity?.distance === 'number' ? proximity.distance : 0,
    radio: typeof radioChannel === 'number' && radioChannel > 0 ? radioChannel : 0,
    talking: NetworkIsPlayerTalking(PlayerId()),
    radioTalking: isRadioTalking ? Boolean(isRadioTalking()) : false,
  }
}

function readVitals(): HudVitals {
  const ped = PlayerPedId()
  const maxHealth = GetEntityMaxHealth(ped)
  const usable = Math.max(1, maxHealth - 100)
  const hp = ((GetEntityHealth(ped) - 100) / usable) * 100

  return {
    health: Math.max(0, Math.min(100, Math.round(hp))),
    armor: Math.max(0, Math.min(100, Math.round(GetPedArmour(ped)))),
    hunger: statuses.hunger ?? null,
    thirst: statuses.thirst ?? null,
    stress: statuses.stress ?? null,
  }
}

function readVehicle(): HudVehicle {
  const ped = PlayerPedId()
  const vehicle = GetVehiclePedIsIn(ped, false)

  // 仅驾驶员显示车速（副驾/后座不占用 HUD）
  if (!vehicle || vehicle === 0 || GetPedInVehicleSeat(vehicle, -1) !== ped) return { ...DEFAULT_VEHICLE }

  const gear = GetVehicleCurrentGear(vehicle)

  return {
    active: true,
    speed: Math.max(0, Math.round(GetEntitySpeed(vehicle) * 3.6)),
    gear: gear > 0 ? gear : null,
  }
}

function sample(): void {
  if (!state.visible) return

  const now = GetGameTimer()
  if (now - statusCheckedAt >= STATUS_POLL_MS) {
    statusCheckedAt = now
    readStatuses()
  }

  state.money = { cash: readCash(), bank: state.money.bank }
  state.vitals = readVitals()
  state.voice = readVoice()
  state.vehicle = readVehicle()

  if (now - lastFullPush >= FULL_PUSH_MS) {
    lastFullPush = now
    pushAll()
    return
  }

  push({
    money: state.money,
    vitals: state.vitals,
    voice: state.voice,
    vehicle: state.vehicle,
  })
}

function requestSnapshot(): void {
  emitNet(`${RESOURCE}:snapshot`)
}

function syncLoop(): void {
  if (state.identity) return
  if (syncAttempts >= 40) return
  syncAttempts += 1
  requestSnapshot()
}


onNet(`${RESOURCE}:sync`, (data: HudSync) => {
  const identity = data?.identity
  if (!identity || typeof identity.name !== 'string') return

  state.identity = { name: identity.name, stateId: identity.stateId, serverId: identity.serverId }
  readStatuses()
  statusCheckedAt = GetGameTimer()
  state.money = { cash: readCash(true), bank: typeof data.bank === 'number' ? data.bank : null }

  push({ identity: state.identity, money: state.money }, true)
})

// 银行余额变化（服务端 ox_core 账户事件推送）
onNet(`${RESOURCE}:bank`, (bank: number | null) => {
  state.money = { cash: state.money.cash, bank: typeof bank === 'number' ? bank : null }
  push({ money: state.money })
})

// 角色载入 / 切换 / 退出：角色打开时先清空，避免旧角色数据串台
onNet('ox:setActiveCharacter', () => {
  syncAttempts = 0
  requestSnapshot()
})

onNet('ox:startCharacterSelect', () => {
  clearCharacter()
  push({ identity: null, money: state.money, vitals: state.vitals }, true)
})

on('playerSpawned', () => {
  syncAttempts = 0
  requestSnapshot()
})

// 背包变化时重读现金，不做轮询（这两个是 ox_inventory 服务端下发的 net 事件，必须用 onNet）
onNet('ox_inventory:updateSlots', () => {
  cashDirty = true
})
onNet('ox_inventory:itemNotify', () => {
  cashDirty = true
})

// 其余初始化统一兜底：任何一步抛错都不影响上面的 NUI 回调注册
try {
  RegisterCommand(
    'hud',
    () => {
      state.visible = !state.visible
      pushVisibility()
      if (state.visible) sample()
    },
    false,
  )

  setInterval(sample, TICK_MS)
  setInterval(syncLoop, 1500)
  syncAttempts = 0
  requestSnapshot()

  // 给服务端留一条“客户端脚本确实执行了”的日志线索
  emitNet(`${RESOURCE}:boot`, VERSION)
  console.log(`[${RESOURCE}] client init done`)
} catch (error) {
  console.error(`[${RESOURCE}] client init failed: ${String(error)}`)
}
