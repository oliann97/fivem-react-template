const RESOURCE = 'lanport_hud'

export const isEnvBrowser = (): boolean => !(window as unknown as { invokeNative?: unknown }).invokeNative

/** 统一的 NUI → 客户端调用封装，失败只记日志不抛错。 */
export async function fetchNui<T = unknown>(event: string, data: unknown = {}): Promise<T | null> {
  if (isEnvBrowser()) return null

  const resource = (window as unknown as { GetParentResourceName?: () => string }).GetParentResourceName?.() ?? RESOURCE

  try {
    const response = await fetch(`https://${resource}/${event}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify(data),
    })

    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return (await response.json()) as T
  } catch (error) {
    console.error(`[${RESOURCE}] fetchNui(${event}) failed`, error)
    return null
  }
}
