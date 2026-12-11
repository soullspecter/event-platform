import { Type } from 'class-transformer';
import { IsArray, IsDateString, IsInt, IsOptional, IsString, Matches, MaxLength, ValidateIf, ValidateNested } from 'class-validator';

import { SaveLocationPlaceDto } from '../../location-places/dto/save-location-place.dto';

export class SaveCommonScheduleItemDto {
    @IsOptional()
    @IsInt()
    commonItemId?: number | null;

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    @MaxLength(255, { each: true })
    names?: string[];

    @IsOptional()
    @ValidateIf((_, value) => value !== null)
    @IsDateString()
    itemDate?: string | null;

    @IsOptional()
    @ValidateIf((_, value) => value !== null)
    @Matches(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/)
    startTime?: string | null;

    @IsOptional()
    @ValidateIf((_, value) => value !== null)
    @Matches(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/)
    endTime?: string | null;

    @IsOptional()
    @ValidateNested()
    @Type(() => SaveLocationPlaceDto)
    location?: SaveLocationPlaceDto | null;
}
