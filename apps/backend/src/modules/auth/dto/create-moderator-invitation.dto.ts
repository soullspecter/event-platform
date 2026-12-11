import { IsInt, IsOptional, Min } from 'class-validator';

export class CreateModeratorInvitationDto {
    @IsOptional()
    @IsInt()
    @Min(1)
    eventId?: number;
}
