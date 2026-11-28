// Rate limiting with express-rate-limit.
// The limits are counted per client IP address.
import { rateLimit, MemoryStore } from 'express-rate-limit'

// the stores are exported so the tests can reset the counters
export const apiStore = new MemoryStore()
export const loginStore = new MemoryStore()

const tooMany = (req, res, next, options) =>
    res.status(options.statusCode).json({ error: options.message })

// all requests: at most 100 requests in 15 minutes
export const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 100,
    standardHeaders: 'draft-8',   // sends RateLimit and RateLimit-Policy headers
    legacyHeaders: false,
    message: 'Too many requests, please try again later',
    handler: tooMany,
    store: apiStore
})

// POST /auth/login: at most 5 failed logins in 15 minutes (protects against password guessing).
// Successful logins are not counted.
export const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: 'Too many failed login attempts, please try again later',
    handler: tooMany,
    store: loginStore
})

// reset all counters (used by the tests)
export function resetLimits() {
    apiStore.resetAll()
    loginStore.resetAll()
}
