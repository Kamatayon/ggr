import { setTimeout as delay } from 'node:timers/promises';
import { BeforeApplicationShutdown, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { connect } from 'amqp-connection-manager';
import type { Channel, ConsumeMessage } from 'amqplib';
import { BET_QUEUE, declareTopology } from './broker';
import { loadRates, rabbitUrl } from '../config/environment';
import { InvalidEvent, parseEvent } from './events';
import { TournamentService } from '../tournament/tournament.service';

@Injectable()
export class BetConsumerService implements OnModuleInit, BeforeApplicationShutdown {
  private readonly logger = new Logger(BetConsumerService.name);
  private readonly rates = loadRates(process.env.USD_RATES || '{}');
  private connection?: ReturnType<typeof connect>;
  private subscription?: Channel;

  constructor(private readonly tournament: TournamentService) {}

  onModuleInit(): void {
    const connection = connect([rabbitUrl()], {
      heartbeatIntervalInSeconds: 10,
      reconnectTimeInSeconds: 5,
      connectionOptions: { timeout: 5000 },
    });
    this.connection = connection;
    connection.on('connectFailed', ({ err }: { err: Error }) => this.logger.warn(err.message));
    connection.on('disconnect', ({ err }: { err?: Error }) => {
      this.subscription = undefined;
      this.logger.warn(err?.message ?? 'RabbitMQ disconnected');
    });

    const wrapper = connection.createChannel({
      confirm: false,
      setup: async (channel: Channel) => {
        const transport = connection.connection;
        let active = true;
        const restoreSubscription = () => {
          if (!active) return;
          active = false;
          if (this.subscription === channel) this.subscription = undefined;
          // The wrapper opens a new channel when the connection reconnects.
          setTimeout(() => {
            if (transport && this.connection === connection && connection.connection === transport) {
              connection.reconnect();
            }
          }, 1000).unref();
        };
        channel.on('error', (error: Error) => this.logger.error(`RabbitMQ channel error: ${error.message}`));
        channel.once('close', restoreSubscription);

        await declareTopology(channel);
        await channel.prefetch(1);
        await channel.consume(BET_QUEUE, (message) => {
          if (message === null) {
            restoreSubscription();
            return;
          }
          // A delivery tag belongs to this channel, including across reconnection.
          void this.processMessage(channel, message).catch((error: unknown) => {
            this.logger.warn(`Could not acknowledge delivery: ${String(error)}`);
          });
        });
        if (active && this.connection === connection && connection.isConnected()) {
          this.subscription = channel;
          this.logger.log(`Consuming ${BET_QUEUE}`);
        }
      },
    });
    wrapper.on('error', (error: Error) => this.logger.error(error.message));
  }

  isReady(): boolean {
    return this.subscription !== undefined;
  }

  async beforeApplicationShutdown(): Promise<void> {
    const connection = this.connection;
    this.connection = undefined;
    this.subscription = undefined;
    await connection?.close();
  }

  private async processMessage(channel: Channel, message: ConsumeMessage): Promise<void> {
    try {
      const event = parseEvent(message.fields.routingKey, message.content.toString('utf8'));
      if (event.type === 'bet.rollback') {
        await this.tournament.rollback(event.betId);
      } else {
        const rate = this.rates.get(event.currency);
        if (!rate) throw new InvalidEvent(`Unsupported currency: ${event.currency}`);
        await this.tournament.settle(event, rate);
      }
    } catch (error) {
      if (error instanceof InvalidEvent) {
        this.logger.warn(error.message);
        channel.reject(message, false);
        return;
      }

      this.logger.error(`Failed to persist delivery: ${String(error)}`);
      await delay(2000, undefined, { ref: false });
      channel.nack(message, false, true);
      return;
    }

    channel.ack(message);
  }
}
