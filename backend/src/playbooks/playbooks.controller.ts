import { Controller, Get, Param, Query } from '@nestjs/common';
import { DISCLAIMER, playbookIdSchema, playbooksQuerySchema, type PlaybooksQuery } from './playbooks.schemas.js';
import { PlaybooksService } from './playbooks.service.js';

/** The strategy library. Needs a signed-in user, like everything else. */
@Controller('playbooks')
export class PlaybooksController {
  constructor(private readonly playbooks: PlaybooksService) {}

  @Get()
  list(@Query({ schema: playbooksQuerySchema }) query: PlaybooksQuery) {
    return { playbooks: this.playbooks.list(query), disclaimer: DISCLAIMER };
  }

  @Get(':id')
  one(@Param('id', { schema: playbookIdSchema }) id: string) {
    return { playbook: this.playbooks.get(id), disclaimer: DISCLAIMER };
  }
}
