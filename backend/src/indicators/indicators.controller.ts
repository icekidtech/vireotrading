import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { User } from '../users/users.repository.js';
import {
  createIndicatorSchema,
  indicatorIdSchema,
  updateIndicatorSchema,
  type CreateIndicatorBody,
  type UpdateIndicatorBody,
} from './indicators.schemas.js';
import { IndicatorsService } from './indicators.service.js';

/** The signed-in user's own indicators. There is no user id in any request: it always comes from the login. */
@Controller('indicators')
export class IndicatorsController {
  constructor(private readonly indicators: IndicatorsService) {}

  @Get()
  async list(@CurrentUser() user: User) {
    return { indicators: await this.indicators.list(user.id) };
  }

  @Post()
  create(@CurrentUser() user: User, @Body({ schema: createIndicatorSchema }) body: CreateIndicatorBody) {
    return this.indicators.create(user.id, body);
  }

  @Patch(':id')
  update(@CurrentUser() user: User, @Param('id', { schema: indicatorIdSchema }) id: string, @Body({ schema: updateIndicatorSchema }) body: UpdateIndicatorBody) {
    return this.indicators.update(user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: User, @Param('id', { schema: indicatorIdSchema }) id: string) {
    await this.indicators.remove(user.id, id);
  }
}
