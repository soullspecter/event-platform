import { ConflictException, Injectable, InternalServerErrorException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';

import { DatabaseService } from '../../config/database.service';
import { EncryptionService } from '../../common/crypto/encryption.service';

import { users, roles, moderatorInvitations, eventModerators } from '../../../drizzle/schema';

import { RegisterModeratorInvitationDto } from './dto/register-moderator-invitation.dto';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { SessionService } from './session.service';

const MODERATOR_INVITATION_TTL_MS = 48 * 60 * 60 * 1000;

type StoredInvitationStatus = 'pending' | 'accepted' | 'cancelled';
type ModeratorInvitationStatus = StoredInvitationStatus | 'expired';

@Injectable()
export class AuthService {
    constructor(
        private readonly database: DatabaseService,
        private readonly jwtService: JwtService,
        private readonly sessions: SessionService,
        private readonly encryption: EncryptionService,
    ) {}

    private normalizeEmail(email: string): string {
        return email.trim().toLowerCase();
    }

    private hashEmail(email: string): string {
        return this.encryption.emailLookupHash(email);
    }

    private async getRole(roleName: string) {
        const [role] = await this.database.db.select().from(roles).where(eq(roles.roleName, roleName)).limit(1);

        if (!role) {
            throw new InternalServerErrorException(`Роль ${roleName} не найдена`);
        }

        return role;
    }

    private decryptUser(user: typeof users.$inferSelect) {
        return {
            ...user,
            email: this.encryption.decrypt(user.email)!,
            firstName: this.encryption.decrypt(user.firstName)!,
            lastName: this.encryption.decrypt(user.lastName)!,
            middleName: this.encryption.decrypt(user.middleName),
            birthDate: this.encryption.decrypt(user.birthDate)!,
        };
    }

    private async createAuthResponse(user: typeof users.$inferSelect, roleName: string) {
        const decryptedUser = this.decryptUser(user);
        const { sessionId, refreshToken } = await this.sessions.create(user.userId);

        let accessToken: string;

        try {
            accessToken = await this.jwtService.signAsync({
                sub: user.userId,
                email: decryptedUser.email,
                roles: [roleName],
                sid: sessionId,
            });
        } catch (error) {
            await this.sessions.revoke(sessionId, user.userId).catch(() => undefined);
            throw error;
        }

        return {
            accessToken,
            refreshToken,
            user: {
                id: decryptedUser.userId,
                email: decryptedUser.email,
                firstName: decryptedUser.firstName,
                lastName: decryptedUser.lastName,
                middleName: decryptedUser.middleName,
                birthDate: decryptedUser.birthDate,
                roles: [roleName],
            },
        };
    }

    private async createUser(dto: RegisterDto, roleName: string) {
        const email = this.normalizeEmail(dto.email);
        const emailLookupHash = this.hashEmail(email);

        const [existing] = await this.database.db.select({ userId: users.userId }).from(users).where(eq(users.emailLookupHash, emailLookupHash)).limit(1);

        if (existing) {
            throw new ConflictException('Пользователь с таким email уже существует');
        }

        const role = await this.getRole(roleName);

        const passwordHash = await argon2.hash(dto.password, {
            type: argon2.argon2id,
            memoryCost: 19456,
            timeCost: 2,
            parallelism: 1,
        });

        try {
            const [user] = await this.database.db
                .insert(users)
                .values({
                    email: this.encryption.encrypt(email)!,
                    emailLookupHash,
                    passwordHash,
                    firstName: this.encryption.encrypt(dto.firstName.trim())!,
                    lastName: this.encryption.encrypt(dto.lastName.trim())!,
                    middleName: this.encryption.encrypt(dto.middleName?.trim() || null),
                    birthDate: this.encryption.encrypt(dto.birthDate)!,
                    roleId: role.roleId,
                })
                .returning();

            return this.createAuthResponse(user, role.roleName);
        } catch (error) {
            if (this.isUniqueViolation(error)) {
                throw new ConflictException('Пользователь с таким email уже существует');
            }
            throw error;
        }
    }

    async register(dto: RegisterDto) {
        return this.createUser(dto, 'user');
    }

    async registerAdmin(dto: RegisterDto) {
        return this.createUser(dto, 'admin');
    }

    async registerEmployee(dto: RegisterDto) {
        return this.createUser(dto, 'employee');
    }

    // ============================================================
    // MODERATOR INVITATIONS
    // ============================================================

    private getModeratorInvitationStatus(invitation: { status: StoredInvitationStatus; createdAt: Date }): ModeratorInvitationStatus {
        if (invitation.status !== 'pending') {
            return invitation.status;
        }

        const expiresAt = invitation.createdAt.getTime() + MODERATOR_INVITATION_TTL_MS;

        return Date.now() >= expiresAt ? 'expired' : 'pending';
    }

    async createModeratorInvitation(eventId?: number) {
        const token = randomBytes(32).toString('base64url');
        const tokenHash = createHash('sha256').update(token).digest('hex');

        const [invitation] = await this.database.db
            .insert(moderatorInvitations)
            .values({
                tokenHash,
                eventId: eventId ?? null,
                status: 'pending',
            })
            .returning({
                id: moderatorInvitations.id,
                createdAt: moderatorInvitations.createdAt,
            });

        return {
            token,
            invitationId: invitation.id,
            createdAt: invitation.createdAt,
            expiresAt: new Date(invitation.createdAt.getTime() + MODERATOR_INVITATION_TTL_MS),
        };
    }

    async getModeratorInvitation(token: string) {
        if (!token || token.length > 200) {
            throw new NotFoundException('Приглашение не найдено');
        }

        const tokenHash = createHash('sha256').update(token).digest('hex');

        const [invitation] = await this.database.db
            .select({
                id: moderatorInvitations.id,
                eventId: moderatorInvitations.eventId,
                status: moderatorInvitations.status,
                createdAt: moderatorInvitations.createdAt,
            })
            .from(moderatorInvitations)
            .where(eq(moderatorInvitations.tokenHash, tokenHash))
            .limit(1);

        if (!invitation) {
            throw new NotFoundException('Приглашение не найдено');
        }

        const status = this.getModeratorInvitationStatus({
            status: invitation.status,
            createdAt: invitation.createdAt,
        });

        return {
            valid: status === 'pending',
            status,
            invitationId: invitation.id,
            eventId: invitation.eventId,
            createdAt: invitation.createdAt,
            expiresAt: new Date(invitation.createdAt.getTime() + MODERATOR_INVITATION_TTL_MS),
        };
    }

    async registerModeratorByInvitation(token: string, dto: RegisterModeratorInvitationDto) {
        if (!token || token.length > 200) {
            throw new NotFoundException('Приглашение недействительно');
        }

        const tokenHash = createHash('sha256').update(token).digest('hex');

        const email = this.normalizeEmail(dto.email);
        const emailLookupHash = this.hashEmail(email);

        const passwordHash = await argon2.hash(dto.password, {
            type: argon2.argon2id,
            memoryCost: 19456,
            timeCost: 2,
            parallelism: 1,
        });

        try {
            const user = await this.database.db.transaction(async (tx) => {
                const [invitation] = await tx.select().from(moderatorInvitations).where(eq(moderatorInvitations.tokenHash, tokenHash)).for('update').limit(1);

                if (!invitation) {
                    throw new NotFoundException('Приглашение не найдено');
                }

                const status = this.getModeratorInvitationStatus({
                    status: invitation.status,
                    createdAt: invitation.createdAt,
                });

                if (status === 'expired') {
                    throw new ConflictException('Срок действия приглашения истёк');
                }

                if (status === 'cancelled') {
                    throw new ConflictException('Приглашение отменено');
                }

                if (status === 'accepted') {
                    throw new ConflictException('Приглашение уже принято');
                }

                const [existing] = await tx.select({ userId: users.userId }).from(users).where(eq(users.emailLookupHash, emailLookupHash)).limit(1);

                if (existing) {
                    throw new ConflictException('Пользователь с таким email уже существует');
                }

                const [role] = await tx.select().from(roles).where(eq(roles.roleName, 'moderator')).limit(1);

                if (!role) {
                    throw new InternalServerErrorException('Роль moderator не найдена');
                }

                const [createdUser] = await tx
                    .insert(users)
                    .values({
                        email: this.encryption.encrypt(email)!,
                        emailLookupHash,
                        passwordHash,
                        firstName: this.encryption.encrypt(dto.firstName.trim())!,
                        lastName: this.encryption.encrypt(dto.lastName.trim())!,
                        middleName: this.encryption.encrypt(dto.middleName?.trim() || null),
                        birthDate: this.encryption.encrypt(dto.birthDate)!,
                        roleId: role.roleId,
                    })
                    .returning();

                // Старый сценарий приглашения создаёт глобальную роль moderator.
                // Если приглашение дополнительно привязано к мероприятию,
                // сохраняем и связь event_moderators.
                if (invitation.eventId !== null) {
                    await tx.insert(eventModerators).values({
                        eventId: invitation.eventId,
                        userId: createdUser.userId,
                    });
                }

                await tx.update(moderatorInvitations).set({ status: 'accepted' }).where(eq(moderatorInvitations.id, invitation.id));

                return createdUser;
            });

            return this.createAuthResponse(user, 'moderator');
        } catch (error) {
            if (this.isUniqueViolation(error)) {
                throw new ConflictException('Пользователь с таким email уже существует');
            }
            throw error;
        }
    }

    async cancelModeratorInvitation(invitationId: string) {
        return this.database.db.transaction(async (tx) => {
            const [invitation] = await tx
                .select({
                    id: moderatorInvitations.id,
                    status: moderatorInvitations.status,
                    createdAt: moderatorInvitations.createdAt,
                })
                .from(moderatorInvitations)
                .where(eq(moderatorInvitations.id, invitationId))
                .for('update')
                .limit(1);

            if (!invitation) {
                throw new NotFoundException('Приглашение не найдено');
            }

            const status = this.getModeratorInvitationStatus({
                status: invitation.status,
                createdAt: invitation.createdAt,
            });

            if (status === 'accepted') {
                throw new ConflictException('Нельзя отменить принятое приглашение');
            }

            if (status === 'cancelled') {
                throw new ConflictException('Приглашение уже отменено');
            }

            if (status === 'expired') {
                throw new ConflictException('Срок действия приглашения истёк');
            }

            await tx.update(moderatorInvitations).set({ status: 'cancelled' }).where(eq(moderatorInvitations.id, invitationId));

            return {
                success: true,
                status: 'cancelled' as const,
            };
        });
    }

    // ============================================================
    // AUTHENTICATION
    // ============================================================

    async login(dto: LoginDto) {
        const email = this.normalizeEmail(dto.email);
        const emailLookupHash = this.hashEmail(email);

        const [row] = await this.database.db
            .select({
                user: users,
                roleName: roles.roleName,
            })
            .from(users)
            .leftJoin(roles, eq(users.roleId, roles.roleId))
            .where(eq(users.emailLookupHash, emailLookupHash))
            .limit(1);

        if (!row) {
            throw new UnauthorizedException('Неверный email или пароль');
        }

        const isLegacyBcrypt = row.user.passwordHash.startsWith('$2');

        const passwordValid = await (async (): Promise<boolean> => {
            try {
                return isLegacyBcrypt ? await bcrypt.compare(dto.password, row.user.passwordHash) : await argon2.verify(row.user.passwordHash, dto.password);
            } catch {
                return false;
            }
        })();

        if (!passwordValid) {
            throw new UnauthorizedException('Неверный email или пароль');
        }

        if (isLegacyBcrypt) {
            const upgradedHash = await argon2.hash(dto.password, {
                type: argon2.argon2id,
                memoryCost: 19456,
                timeCost: 2,
                parallelism: 1,
            });

            await this.database.db.update(users).set({ passwordHash: upgradedHash }).where(eq(users.userId, row.user.userId));
        }

        if (!row.roleName) {
            throw new InternalServerErrorException('Роль пользователя не найдена');
        }

        return this.createAuthResponse(row.user, row.roleName);
    }

    async refresh(refreshToken: string | undefined) {
        if (!refreshToken) {
            throw new UnauthorizedException('Refresh token отсутствует');
        }

        const session = await this.sessions.getSessionForRefresh(refreshToken);

        const [row] = await this.database.db
            .select({
                user: users,
                roleName: roles.roleName,
            })
            .from(users)
            .leftJoin(roles, eq(users.roleId, roles.roleId))
            .where(eq(users.userId, session.userId))
            .limit(1);

        if (!row || !row.roleName) {
            await this.sessions.revoke(session.sessionId, session.userId);

            throw new UnauthorizedException('Пользователь не найден');
        }

        const decryptedUser = this.decryptUser(row.user);

        const accessToken = await this.jwtService.signAsync({
            sub: row.user.userId,
            email: decryptedUser.email,
            roles: [row.roleName],
            sid: session.sessionId,
        });

        const rotated = await this.sessions.rotate(refreshToken);

        return {
            accessToken,
            refreshToken: rotated.refreshToken,
        };
    }

    async logout(refreshToken: string | undefined): Promise<void> {
        if (!refreshToken) return;

        await this.sessions.revokeByRefreshToken(refreshToken);
    }

    async getProfile(userId: number) {
        const [row] = await this.database.db
            .select({
                user: users,
                roleName: roles.roleName,
            })
            .from(users)
            .leftJoin(roles, eq(users.roleId, roles.roleId))
            .where(eq(users.userId, userId))
            .limit(1);

        if (!row) {
            throw new UnauthorizedException('Пользователь не найден');
        }

        const user = this.decryptUser(row.user);

        return {
            id: user.userId,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            middleName: user.middleName,
            birthDate: user.birthDate,
            roles: row.roleName ? [row.roleName] : [],
        };
    }

    async revokeAllSessions(userId: number): Promise<void> {
        await this.sessions.revokeAll(userId);
    }

    private isUniqueViolation(error: unknown): boolean {
        if (!error || typeof error !== 'object') {
            return false;
        }

        const candidate = error as {
            code?: string;
            cause?: unknown;
        };

        if (candidate.code === '23505') {
            return true;
        }

        return candidate.cause ? this.isUniqueViolation(candidate.cause) : false;
    }
}
