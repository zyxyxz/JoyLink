import { Router } from 'express'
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

export default router
