import { Module } from '@nestjs/common';
import { BetsModule } from '../bets/bets.module';
import { HealthController } from './health.controller';

@Module({
  imports: [BetsModule],
  controllers: [HealthController],
})
export class HealthModule {}
