import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { ChainsService } from './chains.service';
import { UploadChainDto } from './dto/upload-chain.dto';

const MAX_CSV_BYTES = 1024 * 1024; // 1 MB is ~10× a full NIFTY chain

@Controller('chains')
export class ChainsController {
  constructor(private readonly chains: ChainsService) {}

  /** multipart/form-data: `file` (CSV) + spot, lotSize, snapshotTime. */
  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_CSV_BYTES, files: 1 },
      fileFilter: (_req, file, cb) => {
        const ok = /\.csv$/i.test(file.originalname) || /csv|text\/plain/.test(file.mimetype);
        cb(ok ? null : new BadRequestException('Upload a .csv file'), ok);
      },
    }),
  )
  upload(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: UploadChainDto,
  ) {
    if (!file) throw new BadRequestException('Attach the option chain CSV as "file"');
    return this.chains.upload(user.id, file.buffer.toString('utf8'), dto, file.originalname);
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.chains.list(user.id);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.chains.get(user.id, id);
  }
}
