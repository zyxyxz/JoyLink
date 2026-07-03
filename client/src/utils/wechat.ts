/**
 * 微信 OAuth 相关工具函数
 */

export interface WeChatUserInfo {
  openid: string
  nickname: string
  avatarUrl: string
  eventId?: string
}

/**
 * 检测是否在微信浏览器中
 */
export function isWeChat(): boolean {
  const ua = navigator.userAgent.toLowerCase()
  return /micromessenger/.test(ua)
}

/**
 * 从 URL 中获取微信 OAuth code
 */
export function getWeChatCode(): string | null {
  const params = new URLSearchParams(window.location.search)
  return params.get('code')
}

/**
 * 发起微信 OAuth 授权
 * @param appId 微信 AppID
 * @param redirectUri 回调地址（当前页面 URL）
 * @param state 状态参数（如 eventId）
 */
export function startWeChatOAuth(appId: string, redirectUri: string, state?: string): void {
  const encodedUri = encodeURIComponent(redirectUri)
  const stateParam = state || 'STATE'
  const authUrl = `https://open.weixin.qq.com/connect/oauth2/authorize?appid=${appId}&redirect_uri=${encodedUri}&response_type=code&scope=snsapi_userinfo&state=${stateParam}#wechat_redirect`

  window.location.href = authUrl
}

/**
 * 通过 code 获取微信用户信息
 * @param code OAuth code
 * @returns 用户信息
 */
export async function getWeChatUserInfo(code: string): Promise<WeChatUserInfo> {
  const apiBase = import.meta.env.VITE_API_BASE || window.location.origin
  const response = await fetch(`${apiBase}/api/wechat/oauth-callback?code=${code}`)

  if (!response.ok) {
    throw new Error(`Failed to get WeChat user info: ${response.statusText}`)
  }

  const data = await response.json()

  if (!data.success) {
    throw new Error('Failed to get WeChat user info')
  }

  return {
    openid: data.openid,
    nickname: data.nickname,
    avatarUrl: data.avatarUrl,
    eventId: data.eventId
  }
}

/**
 * 清除 URL 中的 code 和 state 参数
 */
export function cleanWeChatParams(): void {
  const url = new URL(window.location.href)
  url.searchParams.delete('code')
  url.searchParams.delete('state')
  window.history.replaceState({}, '', url.toString())
}