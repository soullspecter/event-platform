import { ConflictException, Injectable, InternalServerErrorException, UnauthorizedException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { ModeratorInvitation } from './entity/moderator-invitation.entity';
import { RegisterModeratorInvitationDto } from './dto/register-moderator-invitation.dto';

import { User } from '../users/entity/user.entity';
import { Role } from '../users/entity/role.entity';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
    constructor(
        @InjectRepository(User) private readonly usersRepository: Repository<User>,
        @InjectRepository(Role) private readonly rolesRepository: Repository<Role>,
        private readonly jwtService: JwtService,
        private readonly dataSource: DataSource,
    ) {}

    async register(dto: RegisterDto) {
        const email = dto.email.trim().toLowerCase();
        const existingUser = await this.usersRepository.findOne({ where: { email } });
        if (existingUser) throw new ConflictException('Пользователь с таким email уже существует');

        const defaultRole = await this.rolesRepository.findOne({ where: { roleName: 'user' } });
        if (!defaultRole) throw new InternalServerErrorException('Роль не найдена');

        const passwordHash = await bcrypt.hash(dto.password, 12);

        try {
            const user = await this.dataSource.transaction(async (manager) => {
                const newUser = manager.getRepository(User).create({
                    email,
                    passwordHash,
                    firstName: dto.firstName.trim(),
                    lastName: dto.lastName.trim(),
                    middleName: dto.middleName?.trim() || null,
                    birthDate: dto.birthDate,
                    roleId: defaultRole.roleId,
                    role: defaultRole,
                });
                return manager.getRepository(User).save(newUser);
            });
            return this.createAuthResponse(user, [defaultRole.roleName]);
        } catch (error) {
            if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505') {
                throw new ConflictException('Пользователь с таким email уже существует');
            }
            throw error;
        }
    }

    async registerAdmin(dto: RegisterDto) {
        const email = dto.email.trim().toLowerCase();
        const existingUser = await this.usersRepository.findOne({ where: { email } });
        if (existingUser) throw new ConflictException('Пользователь с таким email уже существует');

        const adminRole = await this.rolesRepository.findOne({ where: { roleName: 'admin' } });
        if (!adminRole) throw new InternalServerErrorException('Роль admin не найдена');

        const passwordHash = await bcrypt.hash(dto.password, 12);

        try {
            const user = await this.dataSource.transaction(async (manager) => {
                const newUser = manager.getRepository(User).create({
                    email,
                    passwordHash,
                    firstName: dto.firstName.trim(),
                    lastName: dto.lastName.trim(),
                    middleName: dto.middleName?.trim() || null,
                    birthDate: dto.birthDate,
                    roleId: adminRole.roleId,
                    role: adminRole,
                });
                return manager.getRepository(User).save(newUser);
            });
            return this.createAuthResponse(user, [adminRole.roleName]);
        } catch (error) {
            if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505') {
                throw new ConflictException('Пользователь с таким email уже существует');
            }
            throw error;
        }
    }


    async createModeratorInvitation(createdBy: number) {
        const token = randomBytes(32).toString('base64url');
        const tokenHash = createHash('sha256').update(token).digest('hex');
        const invitationRepo = this.dataSource.getRepository(ModeratorInvitation);
        const invitation = invitationRepo.create({
            tokenHash, createdBy,
            expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
            usedAt: null, revokedAt: null,
        });
        await invitationRepo.save(invitation);
        return { token, invitationId: invitation.id, expiresAt: invitation.expiresAt };
    }

    async getModeratorInvitation(token: string) {
        if (!token || token.length > 200) throw new NotFoundException('Приглашение не найдено');
        const tokenHash = createHash('sha256').update(token).digest('hex');
        const invitation = await this.dataSource.getRepository(ModeratorInvitation).findOne({ where: { tokenHash } });
        if (!invitation || invitation.usedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) {
            throw new NotFoundException('Приглашение недействительно или срок его действия истёк');
        }
        return { valid: true, expiresAt: invitation.expiresAt };
    }

    async registerModeratorByInvitation(token: string, dto: RegisterModeratorInvitationDto) {
        const tokenHash = createHash('sha256').update(token || '').digest('hex');
        const email = dto.email.trim().toLowerCase();
        const passwordHash = await bcrypt.hash(dto.password, 12);
        return this.dataSource.transaction(async (manager) => {
            const invitations = manager.getRepository(ModeratorInvitation);
            const invitation = await invitations.createQueryBuilder('invitation')
                .setLock('pessimistic_write').where('invitation.tokenHash = :tokenHash', { tokenHash }).getOne();
            if (!invitation || invitation.usedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) {
                throw new NotFoundException('Приглашение недействительно или уже использовано');
            }
            const users = manager.getRepository(User);
            if (await users.findOne({ where: { email } })) throw new ConflictException('Пользователь с таким email уже существует');
            const role = await manager.getRepository(Role).findOne({ where: { roleName: 'moderator' } });
            if (!role) throw new InternalServerErrorException('Роль moderator не найдена. Добавьте её в таблицу roles.');
            const user = await users.save(users.create({
                email, passwordHash, firstName: dto.firstName.trim(), lastName: dto.lastName.trim(),
                middleName: dto.middleName?.trim() || null, birthDate: dto.birthDate,
                roleId: role.roleId, role,
            }));
            invitation.usedAt = new Date();
            await invitations.save(invitation);
            return this.createAuthResponse(user, [role.roleName]);
        });
    }

    async login(dto: LoginDto) {
        const email = dto.email.trim().toLowerCase();
        const user = await this.usersRepository.createQueryBuilder('user').addSelect('user.passwordHash').leftJoinAndSelect('user.role', 'role').where('user.email = :email', { email }).getOne();

        if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) {
            throw new UnauthorizedException('Неверный email или пароль');
        }
        return this.createAuthResponse(user, user.role ? [user.role.roleName] : []);
    }

    async getProfile(userId: number) {
        const user = await this.usersRepository.findOne({ where: { userId }, relations: { role: true } });
        if (!user) throw new UnauthorizedException('Пользователь не найден');

        return {
            id: user.userId,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            middleName: user.middleName,
            birthDate: user.birthDate,
            roles: user.role ? [user.role.roleName] : [],
        };
    }

    private async createAuthResponse(user: User, roles: string[]) {
        const accessToken = await this.jwtService.signAsync({ sub: user.userId, email: user.email, roles });
        return {
            accessToken,
            user: {
                id: user.userId,
                email: user.email,
                firstName: user.firstName,
                lastName: user.lastName,
                middleName: user.middleName,
                birthDate: user.birthDate,
                roles,
            },
        };
    }
}
