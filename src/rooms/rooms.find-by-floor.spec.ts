import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { FloorService } from 'floor/floor.service';
import { Room, ROOM_STATUS } from './entities/room.entity';
import { RoomsService } from './rooms.service';

describe('RoomsService.findByFloor', () => {
  let service: RoomsService;
  const repo = { find: jest.fn().mockResolvedValue([]) };

  beforeEach(async () => {
    repo.find.mockClear();
    const module = await Test.createTestingModule({
      providers: [
        RoomsService,
        { provide: getRepositoryToken(Room), useValue: repo },
        { provide: ConfigService, useValue: { get: jest.fn() } },
        { provide: FloorService, useValue: {} },
      ],
    }).compile();
    service = module.get(RoomsService);
  });

  const whereOf = () => repo.find.mock.calls[0][0].where;

  it("returns every room for floor '0' (admin default unchanged)", async () => {
    await service.findByFloor('0');
    expect(whereOf()).toEqual({});
  });

  it('filters by floor', async () => {
    await service.findByFloor('2');
    expect(whereOf()).toEqual({ floor: '2' });
  });

  it('can leave out disabled rooms for the booking calendar', async () => {
    await service.findByFloor('0', true);
    expect(whereOf()).toEqual({ status: ROOM_STATUS.ENABLED });
    repo.find.mockClear();
    await service.findByFloor('3', true);
    expect(whereOf()).toEqual({ floor: '3', status: ROOM_STATUS.ENABLED });
  });
});
