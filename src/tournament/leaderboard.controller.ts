import { BadRequestException, Controller, Get, Headers } from '@nestjs/common';
import { isIdentifier } from '../common/validation';
import { TournamentService } from './tournament.service';

@Controller('leaderboard')
export class LeaderboardController {
  constructor(private readonly tournament: TournamentService) {}

  @Get()
  leaderboard(@Headers('x-player-id') playerId: string | undefined) {
    if (playerId !== undefined && !isIdentifier(playerId)) {
      throw new BadRequestException('Invalid X-Player-Id');
    }
    return this.tournament.leaderboard(playerId ?? null);
  }
}
