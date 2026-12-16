import { IsInt, Min } from 'class-validator';
export class AssignModeratorDto { @IsInt() @Min(1) eventId!: number; }
