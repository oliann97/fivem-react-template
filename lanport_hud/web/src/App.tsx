import { useEffect, useState } from 'react'
import {
  DEFAULT_MONEY,
  DEFAULT_VEHICLE,
  DEFAULT_VITALS,
  DEFAULT_VOICE,
  HudPatch,
  HudState,
} from '../../src/shared/types'
import { useNuiEvent } from './hooks/useNuiEvent'
import { fetchNui, isEnvBrowser, parentResource } from './lib/nui'

const VOICE_MODES = ['Whisper', 'Normal', 'Shout'] as const

const INITIAL: HudState = {
  visible: true,
  identity: null,
  money: { ...DEFAULT_MONEY },
  vitals: { ...DEFAULT_VITALS },
  voice: { ...DEFAULT_VOICE },
  vehicle: { ...DEFAULT_VEHICLE },
}

const money = (value: number | null): string =>
  typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('en-US') : '—'

const BAR_TONES = ['health', 'armor', 'hunger', 'thirst', 'stress'] as const
type BarTone = (typeof BAR_TONES)[number]

function Bar({ value, tone }: { value: number; tone: BarTone }) {
  const width = Math.max(0, Math.min(100, value))
  return (
    <div className="bar">
      <span data-tone={tone} style={{ width: `${width}%` }} />
    </div>
  )
}

export default function App() {
  const [state, setState] = useState<HudState>(INITIAL)

  useNuiEvent<HudPatch>('hud:patch', (patch) => {
    setState((prev) => ({ ...prev, ...patch }))
  })

  useNuiEvent<boolean>('hud:visible', (visible) => {
    setState((prev) => ({ ...prev, visible: Boolean(visible) }))
  })

  // 安全区缩放：1080p 为 1，向上放大到 2（4K），向下不低于 0.85（小窗口）
  useEffect(() => {
    const apply = () => {
      const scale = Math.min(2, Math.max(0.85, window.innerHeight / 1080))
      document.documentElement.style.setProperty('--scale', scale.toFixed(3))
    }

    apply()
    window.addEventListener('resize', apply)
    return () => window.removeEventListener('resize', apply)
  }, [])

  // ready 只用来触发一次整包推送；即便回调没注册（404）也不能影响 HUD 显示
  useEffect(() => {
    let cancelled = false
    const delays = [0, 600, 1500, 3000, 6000]
    let index = 0

    console.log('[lanport_hud] parent resource =', parentResource())

    const attempt = (): void => {
      if (cancelled || index >= delays.length) return
      const delay = delays[index]
      const isLast = index === delays.length - 1
      index += 1

      window.setTimeout(async () => {
        if (cancelled) return
        const result = await fetchNui<{ ok?: boolean }>('ready', {}, !isLast)
        if (result?.ok) {
          console.log('[lanport_hud] nui ready ack')
          return
        }
        if (isLast) console.error('[lanport_hud] nui ready failed after retries; HUD still driven by client pushes')
        attempt()
      }, delay)
    }

    attempt()
    return () => {
      cancelled = true
    }
  }, [])

  // 仅本地 dev 预览用假数据；构建产物里不注入任何 mock，游戏内一律走真实 NUI 消息
  useEffect(() => {
    if (!import.meta.env.DEV || !isEnvBrowser()) return

    setState({
      visible: true,
      identity: { name: 'Michael Arthur', stateId: 'TQ6803', serverId: 12 },
      money: { cash: 1240, bank: 15480 },
      vitals: { health: 87, armor: 42, hunger: 68, thirst: 54, stress: 22 },
      voice: { available: true, mode: 'Normal', distance: 3, radio: 1024, talking: true, radioTalking: false },
      vehicle: { active: true, speed: 64, gear: 4 },
    })

    let speed = 64
    let direction = 1
    const timer = setInterval(() => {
      speed += direction * 3
      if (speed > 118 || speed < 24) direction *= -1
      setState((prev) => ({
        ...prev,
        vehicle: prev.vehicle.active ? { ...prev.vehicle, speed } : prev.vehicle,
      }))
    }, 900)

    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase()
      if (key === 'v') setState((prev) => ({ ...prev, visible: !prev.visible }))
      if (key === 'd')
        setState((prev) => ({
          ...prev,
          vehicle: prev.vehicle.active
            ? { ...DEFAULT_VEHICLE }
            : { active: true, speed: 64, gear: 4 },
        }))
      if (key === 'r')
        setState((prev) => {
          const index = VOICE_MODES.indexOf(prev.voice.mode as (typeof VOICE_MODES)[number])
          const mode = VOICE_MODES[(index + 1) % VOICE_MODES.length]
          return { ...prev, voice: { ...prev.voice, mode, distance: mode === 'Whisper' ? 1.5 : mode === 'Normal' ? 3 : 6 } }
        })
    }

    window.addEventListener('keydown', onKey)
    return () => {
      clearInterval(timer)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  if (!state.visible || !state.identity) return null

  const statuses = [
    { key: 'hunger' as const, label: '饥饿', value: state.vitals.hunger },
    { key: 'thirst' as const, label: '口渴', value: state.vitals.thirst },
    { key: 'stress' as const, label: '压力', value: state.vitals.stress },
  ].filter((item): item is { key: 'hunger' | 'thirst' | 'stress'; label: string; value: number } => typeof item.value === 'number')

  const talking = state.voice.talking || state.voice.radioTalking

  return (
    <div className="hud">
      <section className="panel identity">
        <div className="identity-rail" />
        <div className="identity-body">
          <div className="identity-brand">LANPORT</div>
          <div className="identity-name">{state.identity.name}</div>
          <div className="identity-meta">
            <span className="identity-state">{state.identity.stateId || '—'}</span>
            <span className="identity-dot" />
            <span className="identity-id">ID {state.identity.serverId}</span>
          </div>
        </div>
      </section>

      {state.voice.available && (
        <section className="panel voice">
          <div className="voice-modes">
            {VOICE_MODES.map((mode) => (
              <span key={mode} className="voice-chip" data-active={state.voice.mode === mode}>
                {mode}
              </span>
            ))}
          </div>
          <div className="voice-row">
            <span className="voice-range">
              {state.voice.distance > 0 ? `${state.voice.distance} m` : '—'}
            </span>
            <span className="voice-radio">
              <i>CH</i>
              {state.voice.radio > 0 ? state.voice.radio : '—'}
            </span>
            <span className="voice-talk" data-on={talking}>
              <i className="voice-pulse" />
              {state.voice.talking ? '语音' : state.voice.radioTalking ? '电台' : '静默'}
            </span>
          </div>
        </section>
      )}

      <section className="panel money">
        <div className="money-row">
          <span className="label">现金</span>
          <span className="money-value">{money(state.money.cash)}</span>
        </div>
        <div className="money-row">
          <span className="label">银行</span>
          <span className="money-value">{money(state.money.bank)}</span>
        </div>
      </section>

      <div className="dock">
        {state.vehicle.active && (
          <section className="panel speed">
            <span className="speed-value">{state.vehicle.speed}</span>
            <span className="speed-unit">KM/H</span>
            {state.vehicle.gear !== null && <span className="speed-gear">{state.vehicle.gear} 档</span>}
          </section>
        )}

        <section className="panel vitals">
          <div className="vital">
            <div className="vital-head">
              <span className="label">生命</span>
              <b>{state.vitals.health}</b>
            </div>
            <Bar value={state.vitals.health} tone="health" />
          </div>
          <div className="vital">
            <div className="vital-head">
              <span className="label">护甲</span>
              <b>{state.vitals.armor}</b>
            </div>
            <Bar value={state.vitals.armor} tone="armor" />
          </div>

          {statuses.length > 0 && (
            <div className="statuses" data-count={statuses.length}>
              {statuses.map((status) => (
                <div className="status" key={status.key}>
                  <div className="status-head">
                    <span className="label">{status.label}</span>
                    <b>{Math.round(status.value)}</b>
                  </div>
                  <Bar value={status.value} tone={status.key} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
