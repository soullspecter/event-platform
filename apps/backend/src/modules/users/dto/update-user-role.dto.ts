import { IsIn } from 'class-validator';

export class UpdateUserRoleDto {
    @IsIn(['user', 'moderator'])
    role: 'user' | 'moderator';
}
