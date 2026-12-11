# AES-256-GCM migration for users

## Scope
Encrypts `users.email`, `first_name`, `last_name`, `middle_name`, and `birth_date`.
Passwords remain one-way hashes (Argon2id; legacy bcrypt verification remains).
Email lookup uses a separate HMAC-SHA-256 digest in `email_lookup_hash`.

## Before running
1. Take and verify a Supabase backup.
2. Stop API instances and prevent concurrent registrations/updates.
3. Generate two independent keys:
   - `AES_256_GCM_KEY`: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
   - `EMAIL_LOOKUP_HMAC_KEY`: run the same command again; do not reuse the AES key.
4. Put both values in backend `.env`, never in frontend env or Git.
5. Ensure `DATABASE_URL` points to the intended database.

## Run once
From `apps/backend`:
`node scripts/encrypt-user-pii.cjs`

The script takes an ACCESS EXCLUSIVE lock, encrypts existing plaintext rows, creates the HMAC unique constraint, and rolls back on failure. It is designed to be idempotent for rows already carrying the `enc:v1:` prefix. Do not run while old API instances are serving writes.

## Important compatibility notes
- Drizzle Auth and Users code now expects encrypted values and the new `email_lookup_hash` column.
- The TypeORM `User` entity uses transformers for reads/writes. All app instances must have both keys.
- Name search currently decrypts the user directory in application memory because ciphertext cannot support `ILIKE`. This is suitable only for a small directory; implement blind search tokens before large-scale use.
- Other SQL queries or external services that read `users.email`, names, or birth_date directly will now receive ciphertext and must be audited before production rollout.
- AES-GCM uses a fresh random 96-bit IV per value and authenticates ciphertext. Losing the AES key makes data unrecoverable. Losing the HMAC key breaks email lookup.
- Keep secure offline backups of both keys. Plan key rotation separately; do not simply replace either key.
- TLS setting in the migration script mirrors the project's current Supabase development configuration (`rejectUnauthorized: false`); use trusted CA verification in production.
