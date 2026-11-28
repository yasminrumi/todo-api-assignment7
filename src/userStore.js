// Users and refresh tokens (simulates a database, like todoStore.js).
// Passwords are never stored as plain text, only as bcrypt hashes.
import bcrypt from 'bcryptjs'

// demo users of the application
// username: alice   password: password123
// username: bob     password: secret456
const users = [
    { id: 1, username: 'alice', passwordHash: bcrypt.hashSync('password123', 10) },
    { id: 2, username: 'bob', passwordHash: bcrypt.hashSync('secret456', 10) }
]

// refresh tokens that are still valid.
// Logout and refresh remove a token from here, so it cannot be used again.
let refreshTokens = new Set()

// returns the user if the username and password are correct, otherwise null
export async function checkCredentials(username, password) {
    const user = users.find(anUser => anUser.username === username)
    if (!user)
        return null
    const ok = await bcrypt.compare(password, user.passwordHash)
    return ok ? user : null
}

export function getUserById(id) {
    return users.find(anUser => anUser.id === id)
}

export function saveRefreshToken(token) {
    refreshTokens.add(token)
}

export function isRefreshTokenValid(token) {
    return refreshTokens.has(token)
}

// returns true if the token was removed
export function removeRefreshToken(token) {
    return refreshTokens.delete(token)
}

// remove all refresh tokens (used by the tests)
export function reset() {
    refreshTokens = new Set()
}
