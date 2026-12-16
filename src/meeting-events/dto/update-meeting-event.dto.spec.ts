import { ValidationPipe } from '@nestjs/common';
import { UpdateMeetingEventDto } from './update-meeting-event.dto';

// Same options as the global pipe in main.ts.
const pipe = new ValidationPipe({ whitelist: true });

const base = {
  title: 'Weekly sync',
  description: '',
  start: '2026-12-19 13:00',
  end: '2026-12-19 14:00',
  type: 'internal',
};

const parse = (body: Record<string, unknown>) =>
  pipe.transform(body, { type: 'body', metatype: UpdateMeetingEventDto });

describe('UpdateMeetingEventDto roomId', () => {
  it('keeps a numeric roomId', async () => {
    await expect(parse({ ...base, roomId: 3 })).resolves.toMatchObject({
      roomId: 3,
    });
  });

  it('accepts a numeric string roomId as a number', async () => {
    await expect(parse({ ...base, roomId: '3' })).resolves.toMatchObject({
      roomId: 3,
    });
  });

  it('drops a room name sent by older clients instead of rejecting', async () => {
    const out = await parse({ ...base, roomId: 'Board Room' });
    expect(out.roomId).toBeUndefined();
  });

  it('allows roomId to be omitted', async () => {
    const out = await parse({ ...base });
    expect(out.roomId).toBeUndefined();
  });
});
