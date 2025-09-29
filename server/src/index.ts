import http from 'node:http'
import { Server as SocketServer } from 'socket.io'
import { app } from './app.js'
import { env } from './env.js'
import { setupSocket } from './socket/hub.js'

const server = http.createServer(app)

const io = new SocketServer(server, {
  cors: {
    origin: env.clientOrigin === '*' ? true : env.clientOrigin,
    credentials: true
  }
})

setupSocket(io)

server.listen(env.port, env.host, () => {
  console.log(`JoyLink server listening on http://${env.host}:${env.port}`)
})
