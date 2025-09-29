import dotenv from 'dotenv'
import path from 'node:path'

dotenv.config()

const rootDir = path.resolve(process.cwd(), '..')

export const env = {
  port: parseInt(process.env.PORT || '4000', 10),
  host: process.env.HOST || '0.0.0.0',
  sqlitePath:
    process.env.SQLITE_PATH || path.join(rootDir, 'data', 'joylink.sqlite'),
  clientOrigin: process.env.CLIENT_ORIGIN || '*',
  wechatAppId: process.env.WECHAT_APP_ID || '',
  wechatToken: process.env.WECHAT_TOKEN || '',
  adminSecret: process.env.ADMIN_SECRET || ''
}

export type Env = typeof env
