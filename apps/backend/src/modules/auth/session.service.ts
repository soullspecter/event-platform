import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { RedisService } from '../../config/redis/redis.service';

/**
 * Refresh cookies are issued with the same rolling lifetime.
 * Browsers cap persistent cookies at 400 days; each successful refresh renews
 * the Redis TTL and the browser cookie together.
 */
export const AUTH_SESSION_TTL_SECONDS = 400 * 24 * 60 * 60;

const ROTATE_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if not current then return 0 end
if current ~= ARGV[1] then
  redis.call('SREM', KEYS[2], ARGV[2])
  redis.call('DEL', KEYS[1])
  redis.call('DEL', KEYS[3])
  return -1
end
redis.call('SET', KEYS[1], ARGV[3], 'EX', ARGV[4])
redis.call('EXPIRE', KEYS[3], ARGV[4])
redis.call('EXPIRE', KEYS[2], ARGV[4])
return 1
`;

@Injectable()
export class SessionService {
    constructor(private readonly redis: RedisService) {}

    private sessionKey(id: string): string {
        return `auth:session:${id}`;
    }
    private refreshKey(id: string): string {
        return `auth:refresh:${id}`;
    }
    private userSessionsKey(id: number): string {
        return `auth:user-sessions:${id}`;
    }
    private hash(token: string): string {
        return createHash('sha256').update(token).digest('hex');
    }

    private parseSessionId(token: string): string | null {
        if (typeof token !== 'string' || token.length > 256) return null;
        const parts = token.split('.');
        if (parts.length !== 2 || !parts[1]) return null;
        // Session IDs are generated with randomUUID(); reject arbitrary Redis key input.
        const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
        return uuidPattern.test(parts[0]) ? parts[0] : null;
    }

    private hashesMatch(left: string, right: string): boolean {
        // SHA-256 hashes are fixed-length hex strings; compare bytes in constant time.
        if (!/^[0-9a-f]{64}$/i.test(left) || !/^[0-9a-f]{64}$/i.test(right)) return false;
        return timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
    }

    async create(userId: number): Promise<{ sessionId: string; refreshToken: string }> {
        const sessionId = randomUUID();
        const refreshToken = `${sessionId}.${randomBytes(48).toString('base64url')}`;
        const ttl = AUTH_SESSION_TTL_SECONDS;
        const tx = this.redis.client.multi();

        tx.set(this.sessionKey(sessionId), JSON.stringify({ userId, createdAt: new Date().toISOString() }), 'EX', ttl);
        tx.set(this.refreshKey(sessionId), this.hash(refreshToken), 'EX', ttl);
        tx.sadd(this.userSessionsKey(userId), sessionId);
        tx.expire(this.userSessionsKey(userId), ttl);

        const result = await tx.exec();
        if (!result || result.some(([error]) => error !== null)) {
            await this.revoke(sessionId, userId).catch(() => undefined);
            throw new Error('Could not create refresh session');
        }

        return { sessionId, refreshToken };
    }

    /**
     * Read and validate a refresh session before doing database work.
     * This prevents consuming a valid refresh token if PostgreSQL is
     * temporarily unavailable while loading the user's current account/role.
     */
    async getSessionForRefresh(refreshToken: string): Promise<{ sessionId: string; userId: number }> {
        const sessionId = this.parseSessionId(refreshToken);
        if (!sessionId) throw new UnauthorizedException('Сессия недействительна');

        const [metadata, storedHash] = await this.redis.client.mget(this.sessionKey(sessionId), this.refreshKey(sessionId));

        if (!metadata || !storedHash) {
            throw new UnauthorizedException('Сессия завершена');
        }

        let session: { userId?: number };
        try {
            session = JSON.parse(metadata) as { userId?: number };
        } catch {
            await this.redis.client.del(this.sessionKey(sessionId), this.refreshKey(sessionId));
            throw new UnauthorizedException('Сессия недействительна');
        }

        if (!Number.isInteger(session.userId) || Number(session.userId) <= 0) {
            await this.redis.client.del(this.sessionKey(sessionId), this.refreshKey(sessionId));
            throw new UnauthorizedException('Сессия недействительна');
        }

        if (!this.hashesMatch(storedHash, this.hash(refreshToken))) {
            await this.revoke(sessionId, Number(session.userId));
            throw new UnauthorizedException('Обнаружено повторное использование токена. Войдите заново.');
        }

        return { sessionId, userId: Number(session.userId) };
    }

    async rotate(refreshToken: string): Promise<{ sessionId: string; refreshToken: string; userId: number }> {
        const session = await this.getSessionForRefresh(refreshToken);
        const nextToken = `${session.sessionId}.${randomBytes(48).toString('base64url')}`;

        const result = Number(
            await this.redis.client.eval(
                ROTATE_SCRIPT,
                3,
                this.refreshKey(session.sessionId),
                this.userSessionsKey(session.userId),
                this.sessionKey(session.sessionId),
                this.hash(refreshToken),
                session.sessionId,
                this.hash(nextToken),
                String(AUTH_SESSION_TTL_SECONDS),
            ),
        );

        if (result !== 1) {
            if (result === -1) {
                throw new UnauthorizedException('Обнаружено повторное использование токена. Войдите заново.');
            }
            throw new UnauthorizedException('Сессия завершена');
        }

        return { sessionId: session.sessionId, refreshToken: nextToken, userId: session.userId };
    }

    async isActive(sessionId: string): Promise<boolean> {
        return !!sessionId && (await this.redis.client.exists(this.sessionKey(sessionId))) === 1;
    }

    async getUserId(sessionId: string): Promise<number | null> {
        const value = await this.redis.client.get(this.sessionKey(sessionId));
        if (!value) return null;
        try {
            const parsed = JSON.parse(value) as { userId?: number };
            return Number.isInteger(parsed.userId) && Number(parsed.userId) > 0 ? Number(parsed.userId) : null;
        } catch {
            await this.redis.client.del(this.sessionKey(sessionId), this.refreshKey(sessionId));
            return null;
        }
    }

    async revoke(sessionId: string, userId?: number): Promise<void> {
        const actualUserId = userId ?? (await this.getUserId(sessionId));
        const tx = this.redis.client.multi();
        tx.del(this.sessionKey(sessionId), this.refreshKey(sessionId));
        if (actualUserId) tx.srem(this.userSessionsKey(actualUserId), sessionId);
        await tx.exec();
    }

    async revokeByRefreshToken(refreshToken: string): Promise<void> {
        const sessionId = this.parseSessionId(refreshToken);
        if (!sessionId) return;

        const storedHash = await this.redis.client.get(this.refreshKey(sessionId));
        if (!storedHash || !this.hashesMatch(storedHash, this.hash(refreshToken))) return;

        await this.revoke(sessionId);
    }

    async revokeAll(userId: number): Promise<void> {
        const key = this.userSessionsKey(userId);
        const ids = await this.redis.client.smembers(key);
        const tx = this.redis.client.multi();

        for (const id of ids) {
            tx.del(this.sessionKey(id), this.refreshKey(id));
        }

        tx.del(key);
        await tx.exec();
    }
}
