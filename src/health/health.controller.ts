import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { BetConsumerService } from '../bets/bet-consumer.service';

@Controller('health')
export class HealthController {
  constructor(private readonly consumer: BetConsumerService) {}

  @Get('ready')
  readiness() {
    if (!this.consumer.isReady()) {
      throw new ServiceUnavailableException({ status: 'not_ready' });
    }
    return { status: 'ready' };
  }
}
