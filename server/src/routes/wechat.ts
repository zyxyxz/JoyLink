import { Router, type Request, type Response, type NextFunction } from 'express'
import { env } from '../env.js'

const router = Router()

router.get('/config', (req, res) => {
  const { url } = req.query
  res.json({
    appId: env.wechatAppId,
    timestamp: Math.floor(Date.now() / 1000),
    nonceStr: 'joylink-nonce',
    signature: 'placeholder-signature',
    url
  })
})

/**
 * 微信 OAuth 回调接口
 * 前端通过 PHP 中转获取 code 后，调用此接口换取用户信息
 */
router.get('/oauth-callback', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { code } = req.query

    if (!code || typeof code !== 'string') {
      throw new Error('Missing authorization code')
    }

    console.log('[WeChat OAuth] Exchanging code for access_token:', code)

    // 1. 通过 code 换取 access_token
    const tokenUrl = `https://api.weixin.qq.com/sns/oauth2/access_token?appid=${env.wechatAppId}&secret=${env.wechatSecret}&code=${code}&grant_type=authorization_code`

    const tokenResponse = await fetch(tokenUrl)
    const tokenData = await tokenResponse.json() as {
      access_token?: string
      openid?: string
      errcode?: number
      errmsg?: string
    }

    if (tokenData.errcode) {
      throw new Error(`WeChat token error: ${tokenData.errmsg} (code: ${tokenData.errcode})`)
    }

    if (!tokenData.access_token || !tokenData.openid) {
      throw new Error('Failed to get access_token from WeChat')
    }

    console.log('[WeChat OAuth] Access token received, fetching user info...')

    // 2. 通过 access_token 获取用户信息
    const userInfoUrl = `https://api.weixin.qq.com/sns/userinfo?access_token=${tokenData.access_token}&openid=${tokenData.openid}&lang=zh_CN`

    const userResponse = await fetch(userInfoUrl)
    const userData = await userResponse.json() as {
      openid?: string
      nickname?: string
      headimgurl?: string
      errcode?: number
      errmsg?: string
    }

    if (userData.errcode) {
      throw new Error(`WeChat userinfo error: ${userData.errmsg} (code: ${userData.errcode})`)
    }

    console.log('[WeChat OAuth] User info received:', {
      openid: userData.openid,
      nickname: userData.nickname,
      hasAvatar: !!userData.headimgurl
    })

    // 返回用户信息给前端
    res.json({
      success: true,
      openid: userData.openid || tokenData.openid,
      nickname: userData.nickname || `微信用户${tokenData.openid.slice(-6)}`,
      avatarUrl: userData.headimgurl || ''
    })
  } catch (error) {
    console.error('[WeChat OAuth] Error:', error)
    next(error)
  }
})

export default router
