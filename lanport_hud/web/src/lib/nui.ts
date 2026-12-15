const RESOURCE = 'lanport_hud'

export const isEnvBrowser = (): boolean => !(window as unknown as { invokeNative?: unknown }).invokeNative

/** 优先用 CEF 暴露的父资源名，取不到才退回资源名常量（绝不硬编码 URL）。 */
export function parentResource(): string {
  const getter = (window as unknown as { GetParentResourceName?: () => string }).GetParentResourceName
  try {
    const name = getter?.()
    if (name) return name
  } catch {
    /* ignore */
  }
  return RESOURCE
}

export const callbackUrl = (event: string): string => `https://${parentResource()}/${event}`

/** 统一的 NUI → 客户端调用封装；quiet=true 时不打印错误（用于重试）。 */
export async function fetchNui<T = unknown>(event: string, data: unknown = {}, quiet = false): Promise<T | null> {
  if (isEnvBrowser()) return null

  const url = callbackUrl(event)

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify(data),
    })

    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return (await response.json()) as T
  } catch (error) {
    if (!quiet) console.error(`[${RESOURCE}] fetchNui(${event}) failed ${url}`, error)
    return null
  }
}
