import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
    InternalServerErrorException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';
import { asc, eq } from 'drizzle-orm';

import { DatabaseService } from '../../config/database.service';
import { users, roles } from '../../../drizzle/schema';
import { EncryptionService } from '../../common/crypto/encryption.service';
import { CreateModeratorDto } from './dto/create-moderator.dto';

type UserWithRole = {
    userId: number;
    email: string | null;
    firstName: string | null;
    lastName: string | null;
    middleName: string | null;
    birthDate: string | null;
    role: {
        roleId: number | null;
        roleName: string | null;
    } | null;
};

@Injectable()
export class UsersService {
    constructor(
        private readonly database: DatabaseService,
        private readonly encryption: EncryptionService,
    ) {}

    private decryptRow<T extends UserWithRole>(row: T) {
        return {
            ...row,
            email: this.encryption.decrypt(row.email),
            firstName: this.encryption.decrypt(row.firstName),
            lastName: this.encryption.decrypt(row.lastName),
            middleName: this.encryption.decrypt(row.middleName),
            birthDate: this.encryption.decrypt(row.birthDate),
            role: row.role?.roleId ? row.role : null,
        };
    }

    private async getRole(roleName: 'user' | 'moderator') {
        const [role] = await this.database.db
            .select()
            .from(roles)
            .where(eq(roles.roleName, roleName))
            .limit(1);

        if (!role) {
            throw new InternalServerErrorException(
                `Роль ${roleName} не найдена`,
            );
        }

        return role;
    }

    private async findUserRecord(userId: number) {
        const [row] = await this.database.db
            .select({
                userId: users.userId,
                email: users.email,
                firstName: users.firstName,
                lastName: users.lastName,
                middleName: users.middleName,
                birthDate: users.birthDate,
                role: {
                    roleId: roles.roleId,
                    roleName: roles.roleName,
                },
            })
            .from(users)
            .leftJoin(roles, eq(users.roleId, roles.roleId))
            .where(eq(users.userId, userId))
            .limit(1);

        if (!row) {
            throw new NotFoundException('Пользователь не найден');
        }

        return row;
    }

    async findAll() {
        const rows = await this.database.db
            .select({
                userId: users.userId,
                email: users.email,
                firstName: users.firstName,
                lastName: users.lastName,
                middleName: users.middleName,
                birthDate: users.birthDate,
                role: {
                    roleId: roles.roleId,
                    roleName: roles.roleName,
                },
            })
            .from(users)
            .leftJoin(roles, eq(users.roleId, roles.roleId))
            .orderBy(asc(users.userId));

        return rows.map((row) => this.decryptRow(row));
    }

    async findById(userId: number) {
        const row = await this.findUserRecord(userId);
        return this.decryptRow(row);
    }

    async search(rawQuery: string) {
        const query = String(rawQuery ?? '')
            .trim()
            .toLocaleLowerCase('ru-RU');

        if (query.length < 2) {
            throw new BadRequestException(
                'Введите не менее двух символов для поиска.',
            );
        }

        if (query.length > 100) {
            throw new BadRequestException(
                'Слишком длинный поисковый запрос.',
            );
        }

        // Зашифрованные колонки нельзя искать через ILIKE.
        // Расшифровываем только в памяти приложения.
        const rows = await this.findAll();
        const terms = query.split(/\s+/).filter(Boolean);

        return rows
            .filter((row) => {
                const haystack = [
                    row.email,
                    row.firstName,
                    row.lastName,
                    row.middleName,
                ]
                    .filter(Boolean)
                    .join(' ')
                    .toLocaleLowerCase('ru-RU');

                return terms.every((term) => haystack.includes(term));
            })
            .slice(0, 20);
    }

    async createModerator(dto: CreateModeratorDto) {
        const email = dto.email.trim().toLowerCase();
        const emailLookupHash =
            this.encryption.emailLookupHash(email);

        const [existing] = await this.database.db
            .select({ userId: users.userId })
            .from(users)
            .where(eq(users.emailLookupHash, emailLookupHash))
            .limit(1);

        if (existing) {
            throw new ConflictException(
                'Пользователь с таким email уже существует',
            );
        }

        const role = await this.getRole('moderator');

        // Пароль показывается администратору только один раз.
        const generatedPassword = randomBytes(6)
            .toString('base64url')
            .slice(0, 8);

        const passwordHash = await argon2.hash(generatedPassword, {
            type: argon2.argon2id,
            memoryCost: 19456,
            timeCost: 2,
            parallelism: 1,
        });

        try {
            const [createdUser] = await this.database.db
                .insert(users)
                .values({
                    email: this.encryption.encrypt(email)!,
                    emailLookupHash,
                    passwordHash,
                    firstName: this.encryption.encrypt(dto.firstName.trim())!,
                    lastName: this.encryption.encrypt(dto.lastName.trim())!,
                    middleName: this.encryption.encrypt(
                        dto.middleName?.trim() || null,
                    ),
                    birthDate: this.encryption.encrypt(dto.birthDate)!,
                    roleId: role.roleId,
                })
                .returning();

            return {
                user: {
                    userId: createdUser.userId,
                    email,
                    firstName: dto.firstName.trim(),
                    lastName: dto.lastName.trim(),
                    middleName: dto.middleName?.trim() || null,
                    birthDate: dto.birthDate,
                    role: {
                        roleId: role.roleId,
                        roleName: role.roleName,
                    },
                },
                generatedPassword,
            };
        } catch (error) {
            if (this.isUniqueViolation(error)) {
                throw new ConflictException(
                    'Пользователь с таким email уже существует',
                );
            }
            throw error;
        }
    }

    async updateRole(userId: number, roleName: 'user' | 'moderator') {
        const user = await this.findUserRecord(userId);
        const role = await this.getRole(roleName);

        if (user.role?.roleName === roleName) {
            return this.decryptRow({
                ...user,
                role: {
                    roleId: role.roleId,
                    roleName: role.roleName,
                },
            });
        }

        await this.database.db
            .update(users)
            .set({ roleId: role.roleId })
            .where(eq(users.userId, userId));

        const updated = await this.findUserRecord(userId);
        return this.decryptRow(updated);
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

        return candidate.cause
            ? this.isUniqueViolation(candidate.cause)
            : false;
    }
}
