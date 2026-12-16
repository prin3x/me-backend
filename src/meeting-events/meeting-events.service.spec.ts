import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { StaffContactsService } from '@/staff-contacts/staff-contacts.service';
import { UpdateMeetingEventDto } from './dto/update-meeting-event.dto';
import {
  MeetingEvent,
  MeetingEventType,
} from './entities/meeting-event.entity';
import { MeetingEventsService } from './meeting-events.service';

describe('MeetingEventsService', () => {
  let service: MeetingEventsService;
  const repo = {
    findOne: jest.fn(),
    save: jest.fn(),
    delete: jest.fn(),
    manager: { count: jest.fn() },
  };
  const user = { id: 1 } as any;
  const dto = (extra: Partial<UpdateMeetingEventDto> = {}) =>
    ({
      title: 'Weekly sync',
      description: '',
      start: '2026-12-19 13:00',
      end: '2026-12-19 14:00',
      type: MeetingEventType.INTERNAL,
      ...extra,
    } as UpdateMeetingEventDto);

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MeetingEventsService,
        { provide: getRepositoryToken(MeetingEvent), useValue: repo },
        { provide: StaffContactsService, useValue: {} },
      ],
    }).compile();

    service = module.get<MeetingEventsService>(MeetingEventsService);
    repo.findOne.mockResolvedValue({ id: 25, roomId: 4, createdBy: 1 });
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('update', () => {
    it('keeps the room when roomId is omitted', async () => {
      const findInterval = jest
        .spyOn(service, 'findInterval')
        .mockResolvedValue(undefined);

      const res = await service.update(25, dto(), user);

      expect(res.roomId).toBe(4);
      expect(findInterval).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        4,
        25,
      );
      expect(repo.manager.count).not.toHaveBeenCalled();
      expect(repo.save).toHaveBeenCalled();
    });

    it('moves the booking to a new room and checks conflicts there', async () => {
      repo.manager.count.mockResolvedValue(1);
      const findInterval = jest
        .spyOn(service, 'findInterval')
        .mockResolvedValue(undefined);

      const res = await service.update(25, dto({ roomId: 3 }), user);

      expect(res.roomId).toBe(3);
      expect(findInterval).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        3,
        25,
      );
      expect(repo.save).toHaveBeenCalledWith(
        expect.objectContaining({ roomId: 3 }),
      );
    });

    it('rejects a room that does not exist', async () => {
      repo.manager.count.mockResolvedValue(0);
      jest.spyOn(service, 'findInterval').mockResolvedValue(undefined);

      await expect(
        service.update(25, dto({ roomId: 999 }), user),
      ).rejects.toThrow(new BadRequestException('Room not found'));
      expect(repo.save).not.toHaveBeenCalled();
    });

    it("rejects changes to someone else's booking", async () => {
      repo.findOne.mockResolvedValue({ id: 25, roomId: 4, createdBy: 2 });
      jest.spyOn(service, 'findInterval').mockResolvedValue(undefined);

      await expect(
        service.update(25, dto({ roomId: 3 }), user),
      ).rejects.toThrow(ForbiddenException);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('rejects when the new room is already booked', async () => {
      repo.manager.count.mockResolvedValue(1);
      jest
        .spyOn(service, 'findInterval')
        .mockResolvedValue({ id: 99 } as MeetingEvent);

      await expect(
        service.update(25, dto({ roomId: 7 }), user),
      ).rejects.toThrow('Duplicated Booking');
      expect(repo.save).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('deletes your own booking', async () => {
      await service.remove(25, user);
      expect(repo.delete).toHaveBeenCalledWith(25);
    });

    it("refuses to delete someone else's booking", async () => {
      repo.findOne.mockResolvedValue({ id: 25, roomId: 4, createdBy: 2 });
      await expect(service.remove(25, user)).rejects.toThrow(
        ForbiddenException,
      );
      expect(repo.delete).not.toHaveBeenCalled();
    });
  });
});
