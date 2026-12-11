import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';

import { User } from './entity/user.entity';

@Injectable()
export class UsersService {
    constructor(@InjectRepository(User) private readonly usersRepository: Repository<User>) {}

    async findAll(): Promise<User[]> {
        return this.usersRepository.find({ relations: { role: true } });
    }

    async findById(userId: number): Promise<User | null> {
        return this.usersRepository.findOne({ where: { userId }, relations: { role: true } });
    }

    async search(rawQuery: string) {
        const query = String(rawQuery ?? '').trim();

        if (query.length < 2) {
            throw new BadRequestException('Введите не менее двух символов для поиска.');
        }

        // Поддерживаем запросы из нескольких слов, например "Тайра Михаил":
        // каждое слово должно совпасть хотя бы с одним из полей пользователя.
        const terms = query.split(/\s+/).filter(Boolean).slice(0, 6);
        const qb = this.usersRepository
            .createQueryBuilder('user')
            .leftJoinAndSelect('user.role', 'role');

        terms.forEach((term, index) => {
            const parameter = `searchTerm${index}`;
            const pattern = `%${term.toLocaleLowerCase()}%`;

            qb.andWhere(
                new Brackets((where) => {
                    where
                        .where(`LOWER(user.firstName) LIKE :${parameter}`, { [parameter]: pattern })
                        .orWhere(`LOWER(user.lastName) LIKE :${parameter}`, { [parameter]: pattern })
                        .orWhere(`LOWER(COALESCE(user.middleName, '')) LIKE :${parameter}`, { [parameter]: pattern })
                        .orWhere(`LOWER(user.email) LIKE :${parameter}`, { [parameter]: pattern });
                }),
            );
        });

        const users = await qb
            .orderBy('user.lastName', 'ASC')
            .addOrderBy('user.firstName', 'ASC')
            .take(20)
            .getMany();

        // Возвращаем только поля, нужные админскому интерфейсу.
        // passwordHash и прочие внутренние поля не отправляем клиенту.
        return users.map((user) => ({
            userId: user.userId,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            middleName: user.middleName,
            birthDate: user.birthDate,
            role: user.role
                ? { roleId: user.role.roleId, roleName: user.role.roleName }
                : null,
        }));
    }
}
