import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const PREFIX = 'enc:v1:';

@Injectable()
export class EncryptionService {
    private readonly encryptionKey: Buffer;
    private readonly lookupKey: Buffer;

    constructor(config: ConfigService) {
        this.encryptionKey = this.decodeKey(config.getOrThrow<string>('AES_256_GCM_KEY'), 'AES_256_GCM_KEY');
        this.lookupKey = this.decodeKey(config.getOrThrow<string>('EMAIL_LOOKUP_HMAC_KEY'), 'EMAIL_LOOKUP_HMAC_KEY');
    }

    private decodeKey(value: string, name: string): Buffer {
        let decoded: Buffer;
        try { decoded = Buffer.from(value, 'base64'); } catch { decoded = Buffer.alloc(0); }
        if (decoded.length !== 32 || decoded.toString('base64') !== value) {
            throw new Error(`${name} must be a canonical base64-encoded 32-byte key`);
        }
        return decoded;
    }

    encrypt(value: string | null | undefined): string | null {
        if (value === null || value === undefined) return null;
        const iv = randomBytes(12);
        const cipher = createCipheriv('aes-256-gcm', this.encryptionKey, iv);
        const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
        const tag = cipher.getAuthTag();
        return PREFIX + [iv, tag, ciphertext].map((part) => part.toString('base64url')).join('.');
    }

    decrypt(value: string | null | undefined): string | null {
        if (value === null || value === undefined) return null;
        if (!value.startsWith(PREFIX)) {
            throw new InternalServerErrorException('Обнаружены незашифрованные персональные данные; завершите миграцию.');
        }
        try {
            const parts = value.slice(PREFIX.length).split('.');
            if (parts.length !== 3) throw new Error('Invalid encrypted payload');
            const [iv, tag, ciphertext] = parts.map((part) => Buffer.from(part, 'base64url'));
            if (iv.length !== 12 || tag.length !== 16) throw new Error('Invalid AES-GCM parameters');
            const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey, iv);
            decipher.setAuthTag(tag);
            return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
        } catch {
            throw new InternalServerErrorException('Не удалось расшифровать персональные данные.');
        }
    }

    emailLookupHash(normalizedEmail: string): string {
        return createHmac('sha256', this.lookupKey).update(normalizedEmail, 'utf8').digest('hex');
    }

    verifyKeyConfiguration(): void {
        // Constructor validates both independent 256-bit keys at application startup.
        if (this.encryptionKey.length !== 32 || this.lookupKey.length !== 32) throw new Error('Invalid cryptographic key configuration');
    }
}
