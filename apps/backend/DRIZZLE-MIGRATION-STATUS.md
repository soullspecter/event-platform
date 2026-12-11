# Drizzle migration status

## Completed in this archive

- Drizzle PostgreSQL provider and schema baseline (29 tables).
- AuthService and UsersService converted from TypeORM repositories/query builders to Drizzle queries.
- AuthModule and UsersModule no longer use TypeORM repositories.
- 10-minute Access JWTs, opaque rotating Refresh Tokens, Redis-backed persistent sessions, HttpOnly cookie delivery.
- Session checks during JWT validation, logout revocation, refresh-token replay detection.
- Argon2id for new passwords and transparent bcrypt-to-Argon2id upgrade for existing accounts.
- Event-bound moderator invitations and transactional assignment to `event_moderators`.

## Not yet completed

- Remaining event, schedule, registration, attendance, questionnaire, selection, and certificate modules still use TypeORM.
- TypeORM packages and root TypeORM connection remain until those modules are migrated.
- AES-256-GCM personal-data encryption requires a schema migration and data backfill; it is not active in this archive. See `AUTH-DRIZZLE-STAGE.md`.
- Password recovery/change endpoints and email delivery are not implemented in this stage.
- Build and tests could not be run in this environment because dependencies are not installed and package registry access timed out.

## Safe next steps

1. Run `npm install` once to reconcile `package-lock.json` with the newly added runtime dependencies.
2. Start Redis and configure `REDIS_URL`.
3. Configure `DATABASE_URL` and `JWT_SECRET`.
4. Run `npm run build` and `npm test`; report any output for fixes.
5. Test register/login/refresh/logout and moderator invitation flows against a development database, never production.
