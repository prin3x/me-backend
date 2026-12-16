import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseInterceptors,
  UploadedFile,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  IMAGE_MAX_SIZE,
  ResizeUploadedImages,
} from 'utils/resize-uploaded-image';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthPayload, IAuthPayload } from 'auth/auth.decorator';
import { JwtAuthGuard } from 'auth/jwt-auth-guard';
import { Roles } from 'auth/roles.decorator';
import { ADMIN_ROLES, RolesGuard } from 'auth/roles.guard';
import { CarouselService } from './carousel.service';
import { CreateCarouselDto } from './dto/create-carousel.dto';
import {
  ListBasicOperationCarousel,
  ListQueryParamsCarouselDTO,
} from './dto/get-carousel.dto';
import { UpdateCarouselDto } from './dto/update-carousel.dto';
import { UpdateCarouselStatusDto } from './dto/update-status-carousel.dto';

@Controller('carousel')
export class CarouselController {
  constructor(private readonly carouselService: CarouselService) {}

  @Roles(['admin'])
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post()
  @UseInterceptors(
    FileInterceptor('image'),
    ResizeUploadedImages(IMAGE_MAX_SIZE.banner),
  )
  create(
    @UploadedFile() image: Express.Multer.File,
    @Body() createPostDto,
    @AuthPayload() authPayload: IAuthPayload,
  ) {
    const set: CreateCarouselDto = {
      ...createPostDto,
      image,
    };
    return this.carouselService.create(set, authPayload);
  }

  @Roles([ADMIN_ROLES.USER, ADMIN_ROLES.ADMIN])
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get()
  findAll() {
    return this.carouselService.findAll();
  }

  @Roles([ADMIN_ROLES.USER, ADMIN_ROLES.ADMIN])
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get('/all')
  findAllNoExclude(@Query() q: ListQueryParamsCarouselDTO) {
    const queryString: ListBasicOperationCarousel =
      this.carouselService.parseQueryString(q);
    return this.carouselService.findAllNoExclude(queryString);
  }

  @Roles([ADMIN_ROLES.USER, ADMIN_ROLES.ADMIN])
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.carouselService.findOneById(+id);
  }

  @Roles(['admin'])
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch(':id')
  @UseInterceptors(
    FileInterceptor('image'),
    ResizeUploadedImages(IMAGE_MAX_SIZE.banner),
  )
  update(
    @UploadedFile() image: Express.Multer.File,
    @Param('id') id: string,
    @Body() updateCarouselDto: UpdateCarouselDto,
    @AuthPayload() admin: IAuthPayload,
  ) {
    updateCarouselDto.image = image;
    return this.carouselService.update(+id, updateCarouselDto, admin);
  }

  @Roles(['admin'])
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch(':id/status')
  updateStatus(
    @Param('id') id: string,
    @Body() updateCarouselStatusDto: UpdateCarouselStatusDto,
  ) {
    return this.carouselService.updateStatus(+id, updateCarouselStatusDto);
  }

  @Roles(['admin'])
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.carouselService.remove(+id);
  }
}
