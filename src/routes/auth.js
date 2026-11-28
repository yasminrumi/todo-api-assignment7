import express from 'express'
import * as users from '../userStore.js'
import { createAccessToken, createRefreshToken, verifyRefreshToken } from '../auth.js'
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

// creates a new refresh token, saves it and puts it in the cookie,
// then sends the new access token in the body
function sendTokens(res, user, status = 200) {
    const refreshToken = createRefreshToken(user)
    users.saveRefreshToken(refreshToken)
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, { ...cookieOptions, maxAge: REFRESH_TOKEN_MAX_AGE_MS })
    res.status(status).json({
        accessToken: createAccessToken(user),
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

    sendTokens(res, user)
})

// POST /auth/refresh  uses the refresh token from the cookie.
// The old refresh token is removed and a new one is given (token rotation).
router.post('/refresh', (req, res) => {
    const token = req.cookies[REFRESH_COOKIE_NAME]
    if (!token)
        return res.status(401).json({ error: 'Refresh token is missing' })

    const payload = verifyRefreshToken(token)
    if (!payload || !users.isRefreshTokenValid(token)) {
        res.clearCookie(REFRESH_COOKIE_NAME, cookieOptions)
        return res.status(401).json({ error: 'Refresh token is invalid or expired' })
    }

    const user = users.getUserById(Number(payload.sub))
    if (!user)
        return res.status(401).json({ error: 'Refresh token is invalid or expired' })

    users.removeRefreshToken(token)
    sendTokens(res, user)
})

// POST /auth/logout  invalidates the refresh token and removes the cookie
router.post('/logout', (req, res) => {
    const token = req.cookies[REFRESH_COOKIE_NAME]
    if (token)
        users.removeRefreshToken(token)
    res.clearCookie(REFRESH_COOKIE_NAME, cookieOptions)
    res.status(204).send()
})

export default router
