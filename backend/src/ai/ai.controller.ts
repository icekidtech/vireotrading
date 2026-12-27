import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { User } from '../users/users.repository.js';
import { askSchema, type AskBody } from './ai.schemas.js';
import { AiService } from './ai.service.js';

/** The AI assistant. Needs a signed-in user, like everything else. */
@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Get('status')
  status() {
    const providers = this.ai.available;
    return { available: providers.length > 0, providers };
  }

  @Post('marks')
  @HttpCode(200)
  marks(@CurrentUser() user: User, @Body({ schema: askSchema }) body: AskBody) {
    return this.ai.ask(user.id, body);
  }
}
