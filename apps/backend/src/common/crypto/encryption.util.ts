import { createCipheriv, createDecipheriv, randomBytes, createHmac } from 'node:crypto';

const PREFIX = 'enc:v1:';
function keyFromEnv(name: string): Buffer {
    const raw = process.env[name];
    if (!raw) throw new Error(`${name} is required`);
    const key = Buffer.from(raw, 'base64');
    if (key.length !== 32 || key.toString('base64') !== raw) throw new Error(`${name} must be base64 for exactly 32 bytes`);
    return key;
}
export function encryptPii(value: string | null): string | null {
    if (value === null) return null;
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', keyFromEnv('AES_256_GCM_KEY'), iv);
    const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return PREFIX + [iv, cipher.getAuthTag(), ciphertext].map((v) => v.toString('base64url')).join('.');
}
export function decryptPii(value: string | null): string | null {
    if (value === null) return null;
    if (!value.startsWith(PREFIX)) throw new Error('Plaintext PII encountered: run the encryption migration first');
    const parts = value.slice(PREFIX.length).split('.');
    if (parts.length !== 3) throw new Error('Invalid encrypted PII payload');
    const [iv, tag, data] = parts.map((v) => Buffer.from(v, 'base64url'));
    if (iv.length !== 12 || tag.length !== 16) throw new Error('Invalid encrypted PII parameters');
    const decipher = createDecipheriv('aes-256-gcm', keyFromEnv('AES_256_GCM_KEY'), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}
export function hashEmail(email: string): string {
    return createHmac('sha256', keyFromEnv('EMAIL_LOOKUP_HMAC_KEY')).update(email.trim().toLowerCase()).digest('hex');
}
