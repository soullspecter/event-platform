import { IsInt, Min } from 'class-validator';
export class CreateModeratorInvitationDto { @IsInt() @Min(1) eventId!: number; }
