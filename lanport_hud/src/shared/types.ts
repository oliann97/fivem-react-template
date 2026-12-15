/**
 * lanport_hud 前后端共享的数据结构。
 * 客户端（dist/client.js）与 NUI（web/src）都从这里取类型，避免两边字段漂移。
 */

/** 语音距离模式：来自 tgiann-voice 的 proximity statebag。 */
export interface HudVoice {
  /** 是否检测到 tgiann-voice（未启动时面板不显示，避免占位假数据） */
  available: boolean
  /** Whisper / Normal / Shout（tgiann-voice settings.modes 的 label） */
  mode: string
  /** 当前距离（米），未知为 0 */
  distance: number
  /** 电台频率，0 表示未开台 */
  radio: number
  /** 麦克风说话中 */
  talking: boolean
  /** 电台发射中 */
  radioTalking: boolean
}

/** 左上身份信息：ox_core characters 表 + 服务器 ID。 */
export interface HudIdentity {
  name: string
  stateId: string
  serverId: number
}

/** 左下资产：现金来自 ox_inventory 的 money 物品，银行来自 ox_core 默认账户。 */
export interface HudMoney {
  /** 现金；null 表示 ox_inventory 未就绪 */
  cash: number | null
  /** 银行余额；null 表示 ox_core 无默认账户或未加载 */
  bank: number | null
}

/** 右下生命体征。status 为 null 表示该状态不存在（不显示）。 */
export interface HudVitals {
  health: number
  armor: number
  hunger: number | null
  thirst: number | null
  stress: number | null
}

/** 驾驶时的速度表；无档位数据时 gear 为 null。 */
export interface HudVehicle {
  active: boolean
  speed: number
  gear: number | null
}

export interface HudState {
  visible: boolean
  identity: HudIdentity | null
  money: HudMoney
  vitals: HudVitals
  voice: HudVoice
  vehicle: HudVehicle
}

/** 客户端 → NUI 的增量补丁，只带发生变化的区块。 */
export type HudPatch = Partial<Omit<HudState, 'visible'>>

/** 服务端 → 客户端：身份与银行余额。 */
export interface HudSync {
  identity: HudIdentity
  bank: number | null
}

export const DEFAULT_VOICE: HudVoice = {
  available: false,
  mode: 'Normal',
  distance: 0,
  radio: 0,
  talking: false,
  radioTalking: false,
}

export const DEFAULT_VITALS: HudVitals = {
  health: 100,
  armor: 0,
  hunger: null,
  thirst: null,
  stress: null,
}

export const DEFAULT_MONEY: HudMoney = { cash: null, bank: null }

export const DEFAULT_VEHICLE: HudVehicle = { active: false, speed: 0, gear: null }
