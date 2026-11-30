// Creating and checking JWT tokens, and the middleware that protects the routes.
import jwt from 'jsonwebtoken'
import { randomUUID } from 'node:crypto'
import { isSessionActive } from './userStore.js'
import {
    ACCESS_TOKEN_SECRET, REFRESH_TOKEN_SECRET,
    ACCESS_TOKEN_EXPIRES_IN, REFRESH_TOKEN_EXPIRES_IN
} from './config.js'

// access token: short life (15 min), sent in the Authorization header.
// sid = id of the login session, so the token stops working after logout.
export function createAccessToken(user, sid) {
    return jwt.sign(
        { sub: String(user.id), username: user.username, type: 'access', sid },
        ACCESS_TOKEN_SECRET,
        { expiresIn: ACCESS_TOKEN_EXPIRES_IN }
    )
}

// refresh token: long life (7 days), kept in an HTTP-only cookie.
// jwtid makes every token unique, even if two are made in the same second.
export function createRefreshToken(user, sid) {
    return jwt.sign(
        { sub: String(user.id), type: 'refresh', sid },
        REFRESH_TOKEN_SECRET,
        { expiresIn: REFRESH_TOKEN_EXPIRES_IN, jwtid: randomUUID() }
    )
}

// returns the payload of a valid (not expired) access token, or null
export function verifyAccessToken(token) {
    try {
        const payload = jwt.verify(token, ACCESS_TOKEN_SECRET)
        return payload.type === 'access' ? payload : null
    } catch {
        return null
    }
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
        // the user has logged out: the session does not exist any more
        if (!isSessionActive(payload.sid)) {
            res.set('WWW-Authenticate', 'Bearer error="invalid_token"')
            return res.status(401).json({ error: 'Access token has been revoked (logged out)' })
        }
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
