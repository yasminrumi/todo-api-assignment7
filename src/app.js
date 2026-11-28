import express from 'express'
import cookieParser from 'cookie-parser'
import swaggerUi from 'swagger-ui-express'
import openapi from './openapi.js'

import indexRouter from './routes/index.js'
import authRouter from './routes/auth.js'
import todosRouter from './routes/todos.js'
import { authenticate } from './auth.js'
import { apiLimiter } from './rateLimit.js'

const app = express()

// OpenAPI documentation: http://localhost:3000/doc
// (before the rate limiter, so loading the Swagger page files does not use the API limit)
app.use('/doc', swaggerUi.serve, swaggerUi.setup(openapi, {
    swaggerOptions: { persistAuthorization: true }
}))

// rate limiting for all API requests (100 requests / 15 min per IP)
app.use(apiLimiter)

// support for json and cookies (the refresh token is in a cookie)
app.use(express.json())
app.use(cookieParser())

// public routes: index, login, refresh, logout
app.use('/', indexRouter)
app.use('/auth', authRouter)

// protected routes: a valid access token is required
app.use('/todos', authenticate, todosRouter)

// error handler
app.use((err, req, res, next) => {
    // malformed JSON body => 400 Bad Request
    if (err.type === 'entity.parse.failed')
        return res.status(400).json({ error: "Malformed JSON" })
    // body is bigger than the limit (100 kB) => 413 Payload Too Large
    if (err.type === 'entity.too.large')
        return res.status(413).json({ error: "Request body too large" })
    // unsupported charset or content encoding => 415 Unsupported Media Type
    if (err.type === 'charset.unsupported' || err.type === 'encoding.unsupported')
        return res.status(415).json({ error: "Unsupported charset or content encoding" })
    // any other error => 500 Internal Server Error
    console.error(err)
    res.status(500).json({ error: "Internal server error" })
})

// export the app object to server.js where we referred to this
export default app