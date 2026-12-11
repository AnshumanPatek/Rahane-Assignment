import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { AnalysisService } from './analysis.service';
import { AnalyzeDto } from './dto/analyze.dto';

@Controller('analysis')
export class AnalysisController {
  constructor(private readonly analysis: AnalysisService) {}

  @Post()
  @HttpCode(200)
  analyze(@CurrentUser() user: AuthUser, @Body() dto: AnalyzeDto) {
    return this.analysis.analyze(user.id, dto);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.analysis.get(user.id, id);
  }
}
