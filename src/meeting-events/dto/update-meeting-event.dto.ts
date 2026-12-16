import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
} from 'class-validator';
import { MeetingEventType } from 'meeting-events/entities/meeting-event.entity';

export class UpdateMeetingEventDto {
  @IsString()
  title: string;

  @IsOptional()
  @IsString()
  description: string;

  @IsString()
  start: string;

  @IsString()
  end: string;

  @IsOptional()
  @IsBoolean()
  allDay: boolean;

  // Optional: omit to keep the current room. Older clients sent the room
  // *name* here; anything that isn't a whole number is ignored (as before)
  // rather than rejected.
  @IsOptional()
  @Transform(({ value }) =>
    value === null || value === '' || !/^\d+$/.test(String(value))
      ? undefined
      : Number(value),
  )
  @IsInt()
  roomId?: number;

  @IsEnum(MeetingEventType)
  type: MeetingEventType;
}
