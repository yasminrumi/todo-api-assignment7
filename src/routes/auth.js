import express from 'express'
import * as users from '../userStore.js'
import { randomUUID } from 'node:crypto'
import { createAccessToken, createRefreshToken, verifyRefreshToken, verifyAccessToken } from '../auth.js'
import { loginLimiter } from '../rateLimit.js'
import {
    REFRESH_COOKIE_NAME, REFRESH_TOKEN_MAX_AGE_MS,
    ACCESS_TOKEN_EXPIRES_SECONDS, COOKIE_SECURE
} from '../config.js'

const router = express.Router()

// the refresh token cookie: JavaScript in the browser cannot read it (httpOnly),
// and the browser sends it only to /auth/... (path)
const cookieOptions = {
    httpOnly: true,
    secure: COOKIE_SECURE,
    sameSite: 'strict',
    path: '/auth'
}

// creates a new refresh token for the session, saves it and puts it in the cookie,
// then sends the new access token in the body
function sendTokens(res, user, sid) {
    const refreshToken = createRefreshToken(user, sid)
    users.saveRefreshToken(refreshToken)
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, { ...cookieOptions, maxAge: REFRESH_TOKEN_MAX_AGE_MS })
    res.status(200).json({
        accessToken: createAccessToken(user, sid),
        tokenType: 'Bearer',
        expiresIn: ACCESS_TOKEN_EXPIRES_SECONDS
    })
}

// POST /auth/login  body: { "username": "...", "password": "..." }
router.post('/login', loginLimiter, async (req, res) => {
    const { username, password } = req.body || {}
    if (typeof username !== 'string' || typeof password !== 'string' || !username || !password)
        return res.status(400).json({ error: 'username and password are required' })

    const user = await users.checkCredentials(username, password)
    if (!user)
        return res.status(401).json({ error: 'Invalid username or password' })

    // every login starts a new session
    const sid = randomUUID()
    users.createSession(sid, user.id)
    sendTokens(res, user, sid)
})

// POST /auth/refresh  uses the refresh token from the cookie.
// The old refresh token is removed and a new one is given (token rotation).
router.post('/refresh', (req, res) => {
    const token = req.cookies[REFRESH_COOKIE_NAME]
    if (!token)
        return res.status(401).json({ error: 'Refresh token is missing' })

    const payload = verifyRefreshToken(token)
    if (!payload || !users.isRefreshTokenValid(token) || !users.isSessionActive(payload.sid)) {
        res.clearCookie(REFRESH_COOKIE_NAME, cookieOptions)
        return res.status(401).json({ error: 'Refresh token is invalid or expired' })
    }

    const user = users.getUserById(Number(payload.sub))
    if (!user)
        return res.status(401).json({ error: 'Refresh token is invalid or expired' })

    users.removeRefreshToken(token)
    sendTokens(res, user, payload.sid)
})

// POST /auth/logout  ends the session: the refresh token AND the access token stop working.
// The session is found from the refresh token cookie or from the Authorization header.
router.post('/logout', (req, res) => {
    const refreshToken = req.cookies[REFRESH_COOKIE_NAME]
    const [scheme, accessToken] = (req.headers.authorization || '').split(' ')

    const refreshPayload = refreshToken ? verifyRefreshToken(refreshToken) : null
    const accessPayload = scheme === 'Bearer' && accessToken ? verifyAccessToken(accessToken) : null

    if (refreshToken)
        users.removeRefreshToken(refreshToken)
    if (refreshPayload)
        users.removeSession(refreshPayload.sid)
    if (accessPayload)
        users.removeSession(accessPayload.sid)

    res.clearCookie(REFRESH_COOKIE_NAME, cookieOptions)
    res.status(204).send()
})

export default router
