// Settings for authentication.
// In production the secrets must come from environment variables (see .env.example).
// The default values are only for local development and the tests.

export const ACCESS_TOKEN_SECRET = process.env.ACCESS_TOKEN_SECRET || 'dev-access-secret-change-me'
export const REFRESH_TOKEN_SECRET = process.env.REFRESH_TOKEN_SECRET || 'dev-refresh-secret-change-me'

// short life for access tokens, long life for refresh tokens
export const ACCESS_TOKEN_EXPIRES_IN = '15m'
export const ACCESS_TOKEN_EXPIRES_SECONDS = 15 * 60
export const REFRESH_TOKEN_EXPIRES_IN = '7d'
export const REFRESH_TOKEN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

// name of the HTTP-only cookie that holds the refresh token
export const REFRESH_COOKIE_NAME = 'refreshToken'

// cookies are sent only over HTTPS in production (localhost uses plain HTTP)
export const COOKIE_SECURE = process.env.NODE_ENV === 'production'
