/* Run once after a verified database backup:
 * node scripts/encrypt-user-pii.cjs
 * Requires DATABASE_URL, AES_256_GCM_KEY and EMAIL_LOOKUP_HMAC_KEY.
 */
require('dotenv').config();
const { Client } = require('pg');
const { createCipheriv, createHmac, randomBytes } = require('node:crypto');

const prefix = 'enc:v1:';
function key(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  const result = Buffer.from(value, 'base64');
  if (result.length !== 32 || result.toString('base64') !== value) {
    throw new Error(`${name} must be base64 for exactly 32 random bytes`);
  }
  return result;
}
const aesKey = key('AES_256_GCM_KEY');
const hmacKey = key('EMAIL_LOOKUP_HMAC_KEY');
function encrypt(value) {
  if (value === null || value === undefined) return null;
  if (String(value).startsWith(prefix)) return String(value);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', aesKey, iv);
  const ciphertext = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  return prefix + [iv, cipher.getAuthTag(), ciphertext].map((x) => x.toString('base64url')).join('.');
}
function emailHash(value) {
  return createHmac('sha256', hmacKey).update(String(value).trim().toLowerCase()).digest('hex');
}
async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE public.users IN ACCESS EXCLUSIVE MODE');
    await client.query(`
      ALTER TABLE public.users
        ALTER COLUMN email TYPE text,
        ALTER COLUMN first_name TYPE text,
        ALTER COLUMN last_name TYPE text,
        ALTER COLUMN middle_name TYPE text,
        ALTER COLUMN birth_date TYPE text;
    `);
    await client.query('ALTER TABLE public.users ADD COLUMN IF NOT EXISTS email_lookup_hash varchar(64)');
    const { rows } = await client.query(`
      SELECT user_id, email, first_name, last_name, middle_name, birth_date
      FROM public.users ORDER BY user_id
    `);
    const seen = new Set();
    for (const row of rows) {
      const alreadyEncrypted = String(row.email).startsWith(prefix);
      const normalizedEmail = alreadyEncrypted ? null : String(row.email).trim().toLowerCase();
      const digest = alreadyEncrypted
        ? (await client.query('SELECT email_lookup_hash FROM public.users WHERE user_id = $1', [row.user_id])).rows[0].email_lookup_hash
        : emailHash(normalizedEmail);
      if (!digest) throw new Error(`Missing email_lookup_hash for encrypted user_id=${row.user_id}`);
      if (seen.has(digest)) throw new Error(`Duplicate normalized email detected for user_id=${row.user_id}`);
      seen.add(digest);
      await client.query(`
        UPDATE public.users SET
          email = $1,
          email_lookup_hash = $2,
          first_name = $3,
          last_name = $4,
          middle_name = $5,
          birth_date = $6
        WHERE user_id = $7
      `, [
        alreadyEncrypted ? row.email : encrypt(normalizedEmail), digest, encrypt(row.first_name), encrypt(row.last_name),
        encrypt(row.middle_name), encrypt(row.birth_date), row.user_id,
      ]);
    }
    await client.query('ALTER TABLE public.users ALTER COLUMN email_lookup_hash SET NOT NULL');
    await client.query('ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_email_key');
    await client.query('ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_email_lookup_hash_key');
    await client.query('ALTER TABLE public.users ADD CONSTRAINT users_email_lookup_hash_key UNIQUE (email_lookup_hash)');
    await client.query('DROP INDEX IF EXISTS public.idx_users_names');
    await client.query('COMMIT');
    console.log(`Encrypted PII for ${rows.length} users. Keep both keys backed up securely.`);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
