import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { z } from 'zod';
import type { User } from '../users/users.repository.js';
import {
  createDrawingSchema,
  deleteManySchema,
  restoreManySchema,
  drawingIdSchema,
  listDrawingsQuerySchema,
  updateDrawingSchema,
  type CreateDrawingBody,
  type DeleteManyBody,
  type RestoreManyBody,
  type UpdateDrawingBody,
} from './drawings.schemas.js';
import { DrawingsService } from './drawings.service.js';

/** The signed-in user's own drawings. There is no user id in any request: it always comes from the login. */
@Controller('drawings')
export class DrawingsController {
  constructor(private readonly drawings: DrawingsService) {}

  @Get()
  async list(@CurrentUser() user: User, @Query({ schema: listDrawingsQuerySchema }) query: z.infer<typeof listDrawingsQuerySchema>) {
    return { drawings: await this.drawings.list(user.id, query.symbol) };
  }

  @Post()
  create(@CurrentUser() user: User, @Body({ schema: createDrawingSchema }) body: CreateDrawingBody) {
    return this.drawings.create(user.id, body);
  }

  @Post('restore')
  @HttpCode(200)
  async restoreMany(@CurrentUser() user: User, @Body({ schema: restoreManySchema }) body: RestoreManyBody) {
    return { drawings: await this.drawings.restoreMany(user.id, body.drawings) };
  }

  @Post('delete')
  @HttpCode(200)
  removeMany(@CurrentUser() user: User, @Body({ schema: deleteManySchema }) body: DeleteManyBody) {
    return this.drawings.removeMany(user.id, body.ids);
  }

  @Patch(':id')
  update(@CurrentUser() user: User, @Param('id', { schema: drawingIdSchema }) id: string, @Body({ schema: updateDrawingSchema }) body: UpdateDrawingBody) {
    return this.drawings.update(user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: User, @Param('id', { schema: drawingIdSchema }) id: string) {
    await this.drawings.remove(user.id, id);
  }
}
