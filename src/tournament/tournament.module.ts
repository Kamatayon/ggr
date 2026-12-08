import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { LeaderboardController } from './leaderboard.controller';
import { TournamentService } from './tournament.service';

@Module({
  imports: [DatabaseModule],
  controllers: [LeaderboardController],
  providers: [TournamentService],
  exports: [TournamentService],
})
export class TournamentModule {}
