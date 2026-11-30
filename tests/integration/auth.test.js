// Integration tests for authentication (JWT) and rate limiting.
import { describe, test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import app from '../../src/app.js'
import * as users from '../../src/userStore.js'
import { resetLimits } from '../../src/rateLimit.js'
import { ACCESS_TOKEN_SECRET } from '../../src/config.js'

beforeEach(() => {
    users.reset()
    resetLimits()
})

const alice = { username: 'alice', password: 'password123' }

// helper: logs in and returns the response
function login(data = alice) {
    return request(app).post('/auth/login').send(data)
}

// helper: returns "refreshToken=..." from the Set-Cookie header
function refreshCookie(res) {
    const cookie = res.headers['set-cookie'].find(c => c.startsWith('refreshToken='))
    return cookie.split(';')[0]
}

describe('POST /auth/login', () => {
    test('correct username and password => 200 with access token', async () => {
        const res = await login()
        assert.equal(res.status, 200)
        assert.equal(res.body.tokenType, 'Bearer')
        assert.equal(res.body.expiresIn, 900)
        assert.equal(typeof res.body.accessToken, 'string')
    })

    test('access token expires in 15 minutes', async () => {
        const res = await login()
        const payload = jwt.decode(res.body.accessToken)
        assert.equal(payload.exp - payload.iat, 15 * 60)
        assert.equal(payload.username, 'alice')
    })

    test('refresh token is in an HTTP-only cookie that expires in 7 days', async () => {
        const res = await login()
        const cookie = res.headers['set-cookie'].find(c => c.startsWith('refreshToken='))
        assert.ok(cookie, 'refreshToken cookie is set')
        assert.match(cookie, /HttpOnly/)
        assert.match(cookie, /SameSite=Strict/)
        assert.match(cookie, /Path=\/auth/)
        assert.match(cookie, /Max-Age=604800/)
        const payload = jwt.decode(refreshCookie(res).split('=')[1])
        assert.equal(payload.exp - payload.iat, 7 * 24 * 60 * 60)
        // the refresh token is not in the body
        assert.equal(res.body.refreshToken, undefined)
    })

    test('the access token works for /todos', async () => {
        const res = await login()
        const todos = await request(app).get('/todos').set('Authorization', `Bearer ${res.body.accessToken}`)
        assert.equal(todos.status, 200)
    })

    test('wrong password => 401', async () => {
        const res = await login({ username: 'alice', password: 'wrong' })
        assert.equal(res.status, 401)
        assert.equal(res.body.error, 'Invalid username or password')
    })

    test('unknown user => 401', async () => {
        const res = await login({ username: 'nobody', password: 'password123' })
        assert.equal(res.status, 401)
    })

    test('missing password => 400', async () => {
        const res = await login({ username: 'alice' })
        assert.equal(res.status, 400)
    })
})

describe('Access token', () => {
    test('expired access token => 401', async () => {
        const expired = jwt.sign(
            { sub: '1', username: 'alice', type: 'access', exp: Math.floor(Date.now() / 1000) - 10 },
            ACCESS_TOKEN_SECRET
        )
        const res = await request(app).get('/todos').set('Authorization', `Bearer ${expired}`)
        assert.equal(res.status, 401)
        assert.equal(res.body.error, 'Access token has expired')
    })

    test('refresh token cannot be used as access token => 401', async () => {
        const res = await login()
        const refreshToken = refreshCookie(res).split('=')[1]
        const todos = await request(app).get('/todos').set('Authorization', `Bearer ${refreshToken}`)
        assert.equal(todos.status, 401)
    })
})

describe('POST /auth/refresh', () => {
    test('valid refresh token cookie => 200 with new access token and new cookie', async () => {
        const loginRes = await login()
        const res = await request(app).post('/auth/refresh').set('Cookie', refreshCookie(loginRes))
        assert.equal(res.status, 200)
        assert.equal(typeof res.body.accessToken, 'string')
        assert.notEqual(refreshCookie(res), refreshCookie(loginRes))
        const todos = await request(app).get('/todos').set('Authorization', `Bearer ${res.body.accessToken}`)
        assert.equal(todos.status, 200)
    })

    test('old refresh token cannot be used again after refresh (rotation) => 401', async () => {
        const loginRes = await login()
        await request(app).post('/auth/refresh').set('Cookie', refreshCookie(loginRes))
        const res = await request(app).post('/auth/refresh').set('Cookie', refreshCookie(loginRes))
        assert.equal(res.status, 401)
    })

    test('no cookie => 401', async () => {
        const res = await request(app).post('/auth/refresh')
        assert.equal(res.status, 401)
        assert.equal(res.body.error, 'Refresh token is missing')
    })

    test('invalid refresh token => 401', async () => {
        const res = await request(app).post('/auth/refresh').set('Cookie', 'refreshToken=abc')
        assert.equal(res.status, 401)
    })
})

describe('POST /auth/logout', () => {
    test('logout => 204 and the cookie is removed', async () => {
        const loginRes = await login()
        const res = await request(app).post('/auth/logout').set('Cookie', refreshCookie(loginRes))
        assert.equal(res.status, 204)
        const cookie = res.headers['set-cookie'].find(c => c.startsWith('refreshToken='))
        assert.match(cookie, /Expires=Thu, 01 Jan 1970/)
    })

    test('refresh token does not work after logout => 401', async () => {
        const loginRes = await login()
        await request(app).post('/auth/logout').set('Cookie', refreshCookie(loginRes))
        const res = await request(app).post('/auth/refresh').set('Cookie', refreshCookie(loginRes))
        assert.equal(res.status, 401)
    })

    test('access token does not work after logout => 401', async () => {
        const loginRes = await login()
        const token = loginRes.body.accessToken
        assert.equal((await request(app).get('/todos').set('Authorization', `Bearer ${token}`)).status, 200)

        await request(app).post('/auth/logout').set('Cookie', refreshCookie(loginRes))

        const res = await request(app).get('/todos').set('Authorization', `Bearer ${token}`)
        assert.equal(res.status, 401)
        assert.equal(res.body.error, 'Access token has been revoked (logged out)')
    })

    test('logout with only the Authorization header ends the session => 401 for both tokens', async () => {
        const loginRes = await login()
        const token = loginRes.body.accessToken
        const out = await request(app).post('/auth/logout').set('Authorization', `Bearer ${token}`)
        assert.equal(out.status, 204)
        assert.equal((await request(app).get('/todos').set('Authorization', `Bearer ${token}`)).status, 401)
        assert.equal((await request(app).post('/auth/refresh').set('Cookie', refreshCookie(loginRes))).status, 401)
    })

    test('access token from refresh also stops working after logout => 401', async () => {
        const loginRes = await login()
        const refreshRes = await request(app).post('/auth/refresh').set('Cookie', refreshCookie(loginRes))
        const newToken = refreshRes.body.accessToken
        await request(app).post('/auth/logout').set('Cookie', refreshCookie(refreshRes))
        assert.equal((await request(app).get('/todos').set('Authorization', `Bearer ${newToken}`)).status, 401)
    })

    test('logout ends only its own session', async () => {
        const first = await login()
        const second = await login()
        await request(app).post('/auth/logout').set('Cookie', refreshCookie(first))
        assert.equal((await request(app).get('/todos').set('Authorization', `Bearer ${first.body.accessToken}`)).status, 401)
        assert.equal((await request(app).get('/todos').set('Authorization', `Bearer ${second.body.accessToken}`)).status, 200)
    })

    test('logout without a cookie => 204', async () => {
        const res = await request(app).post('/auth/logout')
        assert.equal(res.status, 204)
    })
})

describe('Rate limiting', () => {
    test('responses have RateLimit headers', async () => {
        const res = await request(app).get('/')
        assert.ok(res.headers['ratelimit'])
        assert.ok(res.headers['ratelimit-policy'])
    })

    test('6th failed login in 15 minutes => 429', async () => {
        for (let i = 0; i < 5; i++) {
            const res = await login({ username: 'alice', password: 'wrong' })
            assert.equal(res.status, 401)
        }
        const res = await login({ username: 'alice', password: 'wrong' })
        assert.equal(res.status, 429)
        assert.equal(res.body.error, 'Too many failed login attempts, please try again later')
        // even the correct password is blocked now
        assert.equal((await login()).status, 429)
    })

    test('successful logins are not counted', async () => {
        for (let i = 0; i < 6; i++)
            assert.equal((await login()).status, 200)
    })

    test('more than 100 requests in 15 minutes => 429', async () => {
        for (let i = 0; i < 100; i++)
            await request(app).get('/')
        const res = await request(app).get('/')
        assert.equal(res.status, 429)
        assert.equal(res.body.error, 'Too many requests, please try again later')
    })
})
