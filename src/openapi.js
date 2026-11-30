// OpenAPI description (OAD) of the Todo API.
// Shown as a Swagger page at http://localhost:3000/doc

const id = { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'Todo id (UUID)' }
const error = { content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } }
const todo = { content: { 'application/json': { schema: { $ref: '#/components/schemas/Todo' } } } }
const states = ['todo', 'doing', 'done']

// responses that every protected endpoint can return
const unauthorized = { description: 'Access token is missing, invalid, expired or revoked (logged out)', ...error }
const tooMany = { description: 'Too many requests (rate limit)', ...error }
// the refresh token cookie that login and refresh send back
const setCookie = {
    'Set-Cookie': {
        description: 'HTTP-only cookie with the refresh token (valid 7 days), e.g. ' +
            '`refreshToken=eyJ...; Path=/auth; HttpOnly; SameSite=Strict`',
        schema: { type: 'string' }
    }
}
const tokens = { content: { 'application/json': { schema: { $ref: '#/components/schemas/AccessToken' } } } }

export default {
    openapi: '3.0.3',
    info: {
        title: 'Todo REST API',
        version: '2.0.0',
        description: 'A REST API for a Todo list, built with Node.js and Express.\n\n' +
            '**Authentication:** all `/todos` endpoints need an access token (JWT). ' +
            'Call `POST /auth/login` (e.g. username `alice`, password `password123`), copy the ' +
            '`accessToken` from the response, click **Authorize** and paste it. ' +
            'The access token is valid for 15 minutes. The refresh token (valid 7 days) is kept in an ' +
            'HTTP-only cookie; `POST /auth/refresh` gives a new access token and `POST /auth/logout` ' +
            'ends the session, so both the refresh token and the access token stop working.\n\n' +
            '**Rate limiting:** at most 100 requests per 15 minutes per IP address, and at most ' +
            '5 failed logins per 15 minutes. Over the limit the API returns 429. ' +
            'The `RateLimit` and `RateLimit-Policy` response headers show the limit and how many requests are left.'
    },
    servers: [{ url: 'http://localhost:3000' }],
    tags: [
        { name: 'Auth', description: 'Login, refresh and logout (JWT)' },
        { name: 'Todos', description: 'Operations on Todo items (access token required)' }
    ],
    // by default every endpoint needs the access token; public endpoints use security: []
    security: [{ bearerAuth: [] }],
    paths: {
        '/': {
            get: {
                tags: ['Auth'],
                summary: 'Check that the API is running (public)',
                security: [],
                responses: {
                    200: { description: 'API is running', content: { 'application/json': { schema: { type: 'object', properties: { status: { type: 'string', example: 'running' } } } } } },
                    429: tooMany
                }
            }
        },
        '/auth/login': {
            post: {
                tags: ['Auth'],
                summary: 'Log in and get an access token (public)',
                description: 'Returns an access token in the body and sets the refresh token in an HTTP-only cookie.',
                security: [],
                requestBody: {
                    required: true,
                    content: { 'application/json': { schema: { $ref: '#/components/schemas/Login' } } }
                },
                responses: {
                    200: { description: 'Login OK', headers: setCookie, ...tokens },
                    400: { description: 'username or password is missing', ...error },
                    401: { description: 'Invalid username or password', ...error },
                    429: { description: 'Too many failed login attempts (5 per 15 minutes)', ...error }
                }
            }
        },
        '/auth/refresh': {
            post: {
                tags: ['Auth'],
                summary: 'Get a new access token with the refresh token cookie (public)',
                description: 'The browser sends the refresh token cookie automatically. ' +
                    'The old refresh token is invalidated and a new one is set in the cookie (token rotation).',
                security: [{ refreshCookie: [] }],
                responses: {
                    200: { description: 'New access token', headers: setCookie, ...tokens },
                    401: { description: 'Refresh token is missing, invalid, expired or logged out', ...error },
                    429: tooMany
                }
            }
        },
        '/auth/logout': {
            post: {
                tags: ['Auth'],
                summary: 'Log out (public)',
                description: 'Ends the login session: the refresh token is invalidated, the cookie is removed ' +
                    'and the access token of the session stops working immediately (401 on /todos). ' +
                    'The session is found from the refresh token cookie or from the Authorization header.',
                security: [{ refreshCookie: [] }, { bearerAuth: [] }, {}],
                responses: {
                    204: { description: 'Logged out' },
                    429: tooMany
                }
            }
        },
        '/todos': {
            get: {
                tags: ['Todos'],
                summary: 'Get all todos',
                description: 'Returns JSON by default, or CSV when the request has the header Accept: text/csv.',
                parameters: [{
                    name: 'state', in: 'query', required: false,
                    description: 'Filter todos by state',
                    schema: { type: 'string', enum: states }
                }],
                responses: {
                    200: {
                        description: 'List of todos',
                        content: {
                            'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Todo' } } },
                            'text/csv': {
                                schema: { type: 'string' },
                                example: 'id,title,description,state,dueDate,createdAt,updatedAt\n' +
                                    '3f1c...,"Study REST APIs","Read a dissertation",todo,,1794615838639,1794615838639'
                            }
                        }
                    },
                    400: { description: 'Invalid state filter', ...error },
                    406: { description: 'Requested format is not supported', ...error },
                    401: unauthorized,
                    429: tooMany
                }
            },
            post: {
                tags: ['Todos'],
                summary: 'Create a todo',
                requestBody: {
                    required: true,
                    content: { 'application/json': { schema: { $ref: '#/components/schemas/NewTodo' } } }
                },
                responses: {
                    201: { description: 'Todo created. The Location header has the URL of the new todo.', ...todo },
                    400: { description: 'Invalid input or malformed JSON', ...error },
                    413: { description: 'Request body is bigger than 100 kB', ...error },
                    415: { description: 'Unsupported charset or content encoding', ...error },
                    401: unauthorized,
                    429: tooMany
                }
            }
        },
        '/todos/{id}': {
            get: {
                tags: ['Todos'],
                summary: 'Get one todo',
                parameters: [id],
                responses: {
                    200: { description: 'The todo', ...todo },
                    404: { description: 'Todo not found', ...error },
                    401: unauthorized,
                    429: tooMany
                }
            },
            put: {
                tags: ['Todos'],
                summary: 'Update a todo (only the given fields are changed)',
                parameters: [id],
                requestBody: {
                    required: true,
                    content: { 'application/json': { schema: { $ref: '#/components/schemas/UpdateTodo' } } }
                },
                responses: {
                    200: { description: 'The updated todo', ...todo },
                    400: { description: 'Invalid input', ...error },
                    404: { description: 'Todo not found', ...error },
                    401: unauthorized,
                    429: tooMany
                }
            },
            delete: {
                tags: ['Todos'],
                summary: 'Delete a todo',
                parameters: [id],
                responses: {
                    204: { description: 'Todo deleted' },
                    404: { description: 'Todo not found', ...error },
                    401: unauthorized,
                    429: tooMany
                }
            }
        }
    },
    components: {
        securitySchemes: {
            bearerAuth: {
                type: 'http',
                scheme: 'bearer',
                bearerFormat: 'JWT',
                description: 'Access token from POST /auth/login or POST /auth/refresh (valid 15 minutes)'
            },
            refreshCookie: {
                type: 'apiKey',
                in: 'cookie',
                name: 'refreshToken',
                description: 'HTTP-only cookie with the refresh token (valid 7 days). Set by the server, the browser sends it automatically.'
            }
        },
        schemas: {
            Login: {
                type: 'object',
                required: ['username', 'password'],
                properties: {
                    username: { type: 'string', example: 'alice' },
                    password: { type: 'string', format: 'password', example: 'password123' }
                }
            },
            AccessToken: {
                type: 'object',
                properties: {
                    accessToken: { type: 'string', example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' },
                    tokenType: { type: 'string', example: 'Bearer' },
                    expiresIn: { type: 'integer', description: 'Seconds until the access token expires', example: 900 }
                }
            },
            Todo: {
                type: 'object',
                properties: {
                    id: { type: 'string', example: '3f1c2b9e-1a2b-4c3d-9e8f-123456789abc' },
                    title: { type: 'string', example: 'Study REST APIs' },
                    description: { type: 'string', example: 'Read a dissertation by Roy Fielding' },
                    state: { type: 'string', enum: states, example: 'todo' },
                    dueDate: { type: 'string', format: 'date', nullable: true, example: '2026-12-31' },
                    createdAt: { type: 'integer', example: 1794615838639 },
                    updatedAt: { type: 'integer', example: 1794615838639 }
                }
            },
            NewTodo: {
                type: 'object',
                required: ['title'],
                properties: {
                    title: { type: 'string', example: 'Write API documentation' },
                    description: { type: 'string', example: 'OpenAPI + README examples' },
                    state: { type: 'string', enum: states, default: 'todo' },
                    dueDate: { type: 'string', format: 'date', nullable: true, example: '2026-12-31' }
                }
            },
            UpdateTodo: {
                type: 'object',
                properties: {
                    title: { type: 'string', example: 'New title' },
                    description: { type: 'string' },
                    state: { type: 'string', enum: states, example: 'doing' },
                    dueDate: { type: 'string', format: 'date', nullable: true }
                }
            },
            Error: {
                type: 'object',
                properties: { error: { type: 'string', example: 'Todo not found' } }
            }
        }
    }
}
