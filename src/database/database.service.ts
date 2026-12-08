import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { Pool } from 'pg';
import { databaseUrl } from '../config/environment';

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseService.name);
  readonly pool = new Pool({ connectionString: databaseUrl(), connectionTimeoutMillis: 5000 });

  constructor() {
    this.pool.on('error', (error: Error) => this.logger.error(error.message));
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
