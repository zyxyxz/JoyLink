import dotenv from 'dotenv'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'

// 获取当前文件的目录（__dirname 在 ES 模块中需要这样获取）
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// 项目根目录是当前文件所在目录的上两级
const rootDir = path.resolve(__dirname, '..', '..')

// 从项目根目录加载 .env 文件
dotenv.config({ path: path.join(rootDir, '.env') })

function parseClientOrigin(input?: string | null): '*' | string[] {
  if (!input) {
    return '*'
  }
  const trimmed = input.trim()
  if (!trimmed || trimmed === '*') {
    return '*'
  }
  const origins = trimmed
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
  return origins.length > 0 ? origins : '*'
}

export const env = {
  port: parseInt(process.env.PORT || '4000', 10),
  host: process.env.HOST || '0.0.0.0',
  sqlitePath:
    process.env.SQLITE_PATH || path.join(rootDir, 'data', 'joylink.sqlite'),
  clientOrigin: parseClientOrigin(process.env.CLIENT_ORIGIN),
  wechatAppId: process.env.WECHAT_APPID || process.env.WECHAT_APP_ID || '',
  wechatSecret: process.env.WECHAT_SECRET || '',
  wechatOAuthProxy: process.env.WECHAT_OAUTH_PROXY || '',
  wechatToken: process.env.WECHAT_TOKEN || '',
  adminSecret: process.env.ADMIN_SECRET || ''
}

export type Env = typeof env
