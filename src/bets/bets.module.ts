import { Module } from '@nestjs/common';
import { TournamentModule } from '../tournament/tournament.module';
import { BetConsumerService } from './bet-consumer.service';

@Module({
  imports: [TournamentModule],
  providers: [BetConsumerService],
  exports: [BetConsumerService],
})
export class BetsModule {}
