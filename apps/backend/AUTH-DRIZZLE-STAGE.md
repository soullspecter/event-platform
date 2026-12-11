# Auth + Users: Drizzle migration stage

## What changed

- `AuthService` now uses Drizzle for `users`, `roles`, `moderator_invitations`, and `event_moderators`.
- `UsersService` now uses Drizzle for list, lookup, and search operations.
- Auth and Users Nest modules no longer register TypeORM repositories.
- Access JWT lifetime is 10 minutes.
- Refresh tokens are opaque random values stored only as SHA-256 hashes in Redis and rotated on every refresh.
- Refresh token is delivered only in an HttpOnly cookie; it is never returned in JSON.
- Access JWT contains a session ID and is verified locally by signature, issuer, audience and expiration. JWT validation does not call Redis; the current user and role are loaded from PostgreSQL.
- Logout revokes the current session.
- Reuse of a rotated refresh token revokes that session.
- New passwords use Argon2id. Existing bcrypt password hashes remain supported and are upgraded to Argon2id after successful login.
- Moderator invitations are now event-specific: `POST /auth/moderator-invitations` requires `{ "eventId": number }`; registration creates the `event_moderators` association and consumes the invitation transactionally.
- Fastify cookie support and credentialed CORS are enabled. Every POST endpoint that issues or uses the refresh cookie requires an exact allowed `Origin`.

## Required environment

```dotenv
DATABASE_URL=postgresql://...
DB_POOL_MAX=5
DB_SSL=true
JWT_SECRET=at-least-32-random-bytes
REDIS_PASSWORD=use-a-long-random-password
REDIS_URL=redis://:use-a-long-random-password@localhost:6379
NODE_ENV=development
AUTH_COOKIE_SAME_SITE=lax
AUTH_COOKIE_DOMAIN=
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

Use a trusted TLS connection for PostgreSQL and `rediss://` for Redis in production where appropriate. Do not disable certificate validation in production. For local Redis development, `docker compose -f docker-compose.redis.yml up -d` starts a loopback-only Redis instance with AOF persistence.

## Session policy

Redis session keys and the refresh cookie use a rolling lifetime of 400 days; each successful refresh renews both. This avoids short 12/24/90-day inactivity limits while respecting browser persistent-cookie limits. The browser can still remove the cookie when site data is cleared or due to privacy policies. Redis must be configured with persistence (AOF and/or reliable snapshots) and protected network access. If Redis loses all session data, users will need to sign in again.

## API behaviour

- `POST /auth/register`, `/auth/login`, `/auth/register-admin`, and moderator invitation registration return `{ accessToken, user }` and set the refresh cookie.
- `POST /auth/refresh` reads the refresh cookie, rotates it, and returns `{ accessToken }` while setting the replacement cookie.
- `POST /auth/logout` revokes the session and clears the cookie (204).
- Authenticated API calls continue to send `Authorization: Bearer <accessToken>`.

The frontend must keep the Access JWT in memory (not LocalStorage/IndexedDB) and implement single-flight refresh: only one refresh request should run at a time across concurrent API failures/tabs. A replayed previous refresh token is treated as possible theft and revokes that session.

## Important remaining work

- TypeORM remains in AppModule because the other business modules have not yet been migrated. The target architecture is still Drizzle-only; this is an incremental code migration, not the final state.
- Personal-data AES-256-GCM encryption is not enabled yet. The current PostgreSQL `users` columns are `varchar(255/100)` and `date`, and email has a unique constraint. Encrypting those values safely requires a planned schema migration (ciphertext columns with adequate capacity, an HMAC lookup column/index for email, and a backfill using a separately managed key). Do not claim existing PII is encrypted until that migration and backfill are applied.
- Password-change and password-reset flows still need to call `SessionService.revokeAll(userId)` after a successful credential change.
- Add integration tests against a disposable PostgreSQL + Redis instance before production.
- Frontend offline-auth and queue contract is documented in `PWA-OFFLINE-AUTH-SYNC.md`.
- Generic server-side idempotency by `operationId` is not implemented yet; offline queue retries must not be considered exactly-once until it is added.
- Questionnaire submissions are checked against the server-side availability window at sync time. Offline submission after `availableUntil` needs a product decision about an allowed grace period.

## Dependency installation

New runtime dependencies: `@fastify/cookie`, `argon2`, and `ioredis`. Run `npm install` to reconcile `package-lock.json` before using `npm ci` in CI. The build environment used to prepare this archive had no package registry access, so the lockfile could not be regenerated here.

## Уточнение по выбранной схеме JWT / Redis / PWA

- Access JWT живёт 10 минут и хранится только в оперативной памяти React.
- Refresh Token передаётся только в HttpOnly Cookie.
- Хеш Refresh Token и состояние refresh-сессии хранятся в Redis.
- Refresh Token ротируется при каждом успешном обновлении.
- Повторное использование старого Refresh Token приводит к отзыву соответствующей сессии.
- Проверка подписи и срока Access JWT не обращается к Redis.
- Поэтому отказ Redis не ломает уже выданные Access JWT до их истечения.
- При недоступности Redis временно недоступны login/refresh/logout и создание/отзыв refresh-сессий; новые Access JWT не выдаются.
- Текущая роль пользователя загружается из PostgreSQL, а не берётся из claims JWT.
- После перезапуска PWA Access JWT исчезает из памяти. Для восстановления онлайн PWA использует Refresh Cookie.
- В офлайне приложение показывает локальные данные из IndexedDB и ставит поддерживаемые изменения в очередь; серверные операции выполняются только после восстановления связи и успешной авторизации.

Важно: отзыв refresh-сессии не отзывает уже выданный Access JWT мгновенно. Он остаётся действителен максимум до истечения 10 минут. Это сознательный компромисс, позволяющий не делать Redis обязательным для каждого API-запроса.
