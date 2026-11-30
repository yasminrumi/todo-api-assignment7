# Todo REST API

- **Student:** Mst Yasmin Akter
- **Student ID:** 2310637
- **Course:** API Programming
- **Assignment:** 7. Token-based authentication (JWT) and rate limiting (continues Assignments 4, 5 and 6)

A REST API for a Todo list, built with Node.js and Express.
Each todo has a state: `todo`, `doing` or `done`. Data is kept in an array (no database).

## How to run

    npm install
    npm run dev     # http://localhost:3000
    npm test        # 89 tests

API documentation (Swagger): `http://localhost:3000/doc`

## Authentication (JWT)

All `/todos` endpoints need a valid access token in the header `Authorization: Bearer <token>`.
Public endpoints: `GET /`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` (and `/doc`).

Demo users: `alice` / `password123` and `bob` / `secret456` (stored as bcrypt hashes).

| Token | Lifetime | Where |
|---|---|---|
| Access token | 15 minutes | Response body of login and refresh |
| Refresh token | 7 days | `refreshToken` cookie: `HttpOnly`, `SameSite=Strict`, `Path=/auth` |

| Method | Path | Description | Success | Errors |
|---|---|---|---|---|
| POST | /auth/login | Body `{ "username", "password" }`. Returns the access token and sets the refresh token cookie | 200 | 400, 401, 429 |
| POST | /auth/refresh | Uses the cookie. Returns a new access token and a new refresh token (the old one stops working) | 200 | 401 |
| POST | /auth/logout | Ends the session: the refresh token and the access token stop working, the cookie is cleared | 204 | |

Without a token, or with an invalid or expired token, `/todos` returns **401**.
Every login creates a **session**. Its id (`sid`) is inside both tokens, and the server keeps a list of
active sessions. Logout removes the session (found from the cookie or the `Authorization` header), so after
logout **both** the refresh token and the access token return 401 immediately, not only after 15 minutes.
The secrets come from `ACCESS_TOKEN_SECRET` and `REFRESH_TOKEN_SECRET` (see `.env.example`).

## Rate limiting

Made with [express-rate-limit](https://github.com/express-rate-limit/express-rate-limit) in `src/rateLimit.js`, counted per IP address.

| Limit | Applies to |
|---|---|
| 100 requests / 15 minutes | all API requests (not `/doc`) |
| 5 failed logins / 15 minutes | `POST /auth/login` (successful logins are not counted) |

Over the limit the API returns **429**. The `RateLimit` and `RateLimit-Policy` headers show how many requests are left.

## API documentation (OpenAPI)

`src/openapi.js` describes all endpoints and is shown at `/doc` with swagger-ui-express.
To test `/todos` in Swagger: run `POST /auth/login`, copy the `accessToken`, click **Authorize**, paste it and click **Authorize**.
The documentation includes the `bearerAuth` and `refreshCookie` security schemes and the 401 and 429 responses.

## CSV format

`GET /todos` returns JSON by default, or CSV with the header `Accept: text/csv`.
Another format (e.g. `Accept: application/xml`) returns 406.

## Endpoints

| Method | Path | Success |
|---|---|---|
| POST | /auth/login | 200 + refresh token cookie |
| POST | /auth/refresh | 200 + new refresh token cookie |
| POST | /auth/logout | 204 |
| POST | /todos | 201 + Location header |
| GET | /todos (`?state=todo\|doing\|done`) | 200, JSON or CSV |
| GET | /todos/{id} | 200 |
| PUT | /todos/{id} | 200 |
| DELETE | /todos/{id} | 204 |
| GET | /doc | 200, Swagger page |

## Errors

| Status | When |
|---|---|
| 400 | Malformed JSON or invalid data (title, description, state, dueDate) |
| 401 | Missing, invalid or expired token; wrong username or password |
| 404 | Todo not found |
| 406 | `Accept` format is not JSON or CSV |
| 413 | Body bigger than 100 kB |
| 415 | Unsupported charset or content encoding |
| 429 | Rate limit exceeded |
| 500 | Unexpected server error |

Errors are returned as JSON: `{ "error": "message" }`.

## Data model

| Field | Type | Notes |
|---|---|---|
| id | string | UUID, created by the server |
| title | string | Required |
| description | string | Optional |
| state | string | `todo`, `doing` or `done` (default `todo`) |
| dueDate | string | Optional, `YYYY-MM-DD` |
| createdAt, updatedAt | number | Set by the server |

## Project structure

    src/
      server.js        starts the server
      app.js           express app, /doc, rate limit, routes, error handler
      config.js        token lifetimes, secrets, cookie settings
      auth.js          create and verify JWT tokens, authenticate middleware
      userStore.js     demo users and the list of valid refresh tokens
      rateLimit.js     rate limiters
      openapi.js       OpenAPI description (shown at /doc)
      validation.js    validation functions
      todoStore.js     todo data and functions
      routes/          index.js, auth.js, todos.js
    requests.http      manual test requests (VS Code REST Client)
    tests/
      unit/            validation and todoStore tests
      integration/     todos.test.js and auth.test.js

## Tests

`npm test` runs 89 tests with `node:test` and supertest.
Assignment 7 added `tests/integration/auth.test.js`: login, token lifetimes, HTTP-only cookie,
expired tokens, refresh, logout (also the access token stops working), 401 for every `/todos` endpoint without a token, and 429 for both rate limits.

Manual tests: open `requests.http` in VS Code and run request 0 (login) first, then the others in order.

## Report and reflection

### Assignment 7: Authentication and rate limiting

I added JWT authentication to my Todo API. The user logs in and gets an access token
that works for 15 minutes. The refresh token works for 7 days and is kept in an
HTTP-only cookie, so JavaScript in the browser cannot read it. With `/auth/refresh`
the user gets a new access token, and `/auth/logout` removes the refresh token from
the server. I learned that a JWT cannot be deleted, so the server must remember the
valid refresh tokens to make logout work.

**Fix after feedback:** the teacher noticed that after logout the old access token still worked
for `/todos`. The reason was that a JWT access token is valid until it expires, and logout only
removed the refresh token. I added login sessions: the session id is inside both tokens, the
`authenticate` middleware checks that the session is still active, and logout removes the session.
Now the access token stops working immediately after logout, and I added tests for it.

The hardest part was rate limiting. In Swagger I got 429 Too Many Requests even though
I had sent only a few requests. First I moved `/doc` before the rate limiter, so the
Swagger page files are not counted. It still happened, so I added a temporary logger
that printed every request. It showed that a Chrome extension was sending many requests
to my server in the background. In an Incognito window everything worked. I learned
that logging requests is a good way to find a problem.

### Assignment 6: OpenAPI and CSV

I documented my Todo API with OpenAPI, so the endpoints can be viewed and
tested at `http://localhost:3000/doc`. I also added CSV support to `GET /todos`
using the `Accept` header. At first I could not find where to choose the format
in Swagger, but then I found the Media type list. I learned that one endpoint
can return different formats, and that OpenAPI makes an API easier to test.

### Assignment 5: Testing

My code from Assignment 4 was difficult to test, because the validation functions and
the todos array were inside the router file. I moved the validation to `validation.js`
and the data to `todoStore.js`, and added a `reset()` function so every test starts with
the same data. Then I wrote unit tests and integration tests (supertest) for all endpoints.
Now I can run all tests with one command, `npm test`. I learned that testable code needs
the logic separated from the routes.

### Assignment 4: REST API

I started with the example project from class and made a todos router with full CRUD.
The most challenging part was handling malformed JSON, because Express throws an error
before the route runs, so I added an error handler in `app.js` (400, 413, 415, 500).
I also found that `Date.parse` accepted impossible dates like `2026-02-30` and that PUT
accepted an array, and fixed both. I tested every endpoint with the VS Code REST Client.
In the future, I would use a real database instead of an array.