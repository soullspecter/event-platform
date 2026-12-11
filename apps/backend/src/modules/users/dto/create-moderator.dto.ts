import {
    IsDateString,
    IsEmail,
    IsOptional,
    IsString,
    MaxLength,
} from 'class-validator';

export class CreateModeratorDto {
    @IsEmail()
    @MaxLength(255)
    email: string;

    @IsString()
    @MaxLength(100)
    firstName: string;

    @IsString()
    @MaxLength(100)
    lastName: string;

    @IsOptional()
    @IsString()
    @MaxLength(100)
    middleName?: string;

    @IsDateString()
    birthDate: string;
}
