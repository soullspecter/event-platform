import {
    BadRequestException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';

import { DatabaseService } from '../../config/database.service';
import { users, roles } from '../../../drizzle/schema';
import { EncryptionService } from '../../common/crypto/encryption.service';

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

}
