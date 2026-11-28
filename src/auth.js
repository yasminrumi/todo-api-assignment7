// Creating and checking JWT tokens, and the middleware that protects the routes.
import jwt from 'jsonwebtoken'
import { randomUUID } from 'node:crypto'
import {
    ACCESS_TOKEN_SECRET, REFRESH_TOKEN_SECRET,
    ACCESS_TOKEN_EXPIRES_IN, REFRESH_TOKEN_EXPIRES_IN
} from './config.js'

// access token: short life (15 min), sent in the Authorization header
export function createAccessToken(user) {
    return jwt.sign(
        { sub: String(user.id), username: user.username, type: 'access' },
        ACCESS_TOKEN_SECRET,
        { expiresIn: ACCESS_TOKEN_EXPIRES_IN }
    )
}

// refresh token: long life (7 days), kept in an HTTP-only cookie.
// jwtid makes every token unique, even if two are made in the same second.
export function createRefreshToken(user) {
    return jwt.sign(
        { sub: String(user.id), type: 'refresh' },
        REFRESH_TOKEN_SECRET,
        { expiresIn: REFRESH_TOKEN_EXPIRES_IN, jwtid: randomUUID() }
    )
}

// returns the payload, or null if the token is invalid or expired
export function verifyRefreshToken(token) {
    try {
        const payload = jwt.verify(token, REFRESH_TOKEN_SECRET)
        return payload.type === 'refresh' ? payload : null
    } catch {
        return null
    }
}

// middleware: the request must have the header  Authorization: Bearer <access token>
export function authenticate(req, res, next) {
    const header = req.headers.authorization || ''
    const [scheme, token] = header.split(' ')

    if (scheme !== 'Bearer' || !token) {
        res.set('WWW-Authenticate', 'Bearer')
        return res.status(401).json({ error: 'Access token is missing' })
    }

    try {
        const payload = jwt.verify(token, ACCESS_TOKEN_SECRET)
        if (payload.type !== 'access')
            throw new Error('wrong token type')
        req.user = { id: Number(payload.sub), username: payload.username }
        next()
    } catch (err) {
        res.set('WWW-Authenticate', 'Bearer error="invalid_token"')
        const message = err.name === 'TokenExpiredError'
            ? 'Access token has expired'
            : 'Access token is invalid'
        res.status(401).json({ error: message })
    }
}
