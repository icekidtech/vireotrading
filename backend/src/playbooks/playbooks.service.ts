import { Injectable, NotFoundException } from '@nestjs/common';
import { PLAYBOOKS } from './playbooks.content.js';
import type { Playbook, PlaybooksQuery, PlaybookSummary } from './playbooks.schemas.js';

const summarise = ({ id, title, summary, level, style, direction, markets, timeframes, author }: Playbook): PlaybookSummary => ({ id, title, summary, level, style, direction, markets, timeframes, author });

/** What a search matches against: the words a person might use for the playbook. */
const searchable = (playbook: Playbook) => [playbook.title, playbook.summary, playbook.style, playbook.level, ...playbook.tools].join(' ').toLowerCase();

@Injectable()
export class PlaybooksService {
  list(query: PlaybooksQuery): PlaybookSummary[] {
    const needle = query.q?.toLowerCase();
    return PLAYBOOKS.filter(
      (playbook) =>
        (!query.level || playbook.level === query.level) &&
        (!query.style || playbook.style === query.style) &&
        (!query.market || playbook.markets.includes(query.market)) &&
        (!query.timeframe || playbook.timeframes.includes(query.timeframe)) &&
        (!needle || searchable(playbook).includes(needle)),
    ).map(summarise);
  }

  get(id: string): Playbook {
    const playbook = PLAYBOOKS.find((candidate) => candidate.id === id);
    if (!playbook) throw new NotFoundException('Unknown playbook');
    return playbook;
  }
}
