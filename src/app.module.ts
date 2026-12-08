import { Module } from '@nestjs/common';
import { BetsModule } from './bets/bets.module';
import { HealthModule } from './health/health.module';
import { TournamentModule } from './tournament/tournament.module';

@Module({
  imports: [TournamentModule, BetsModule, HealthModule],
})
export class AppModule {}
