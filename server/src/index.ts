import http from 'node:http'
import { Server as SocketServer } from 'socket.io'
import { app } from './app.js'
import { env } from './env.js'
import { setupSocket } from './socket/hub.js'

const server = http.createServer(app)

const io = new SocketServer(server, {
  cors: {
    origin: env.clientOrigin === '*' ? '*' : env.clientOrigin,
    credentials: true
  },
  // 优化 CDN 环境下的长轮询配置
  pingTimeout: 20000, // 20 秒超时
  pingInterval: 10000, // 每 10 秒心跳
  transports: ['polling', 'websocket'], // 支持降级
  allowUpgrades: true
})

setupSocket(io)

server.listen(env.port, env.host, () => {
  console.log(`JoyLink server listening on http://${env.host}:${env.port}`)
})
