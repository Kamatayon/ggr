import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

type LeaderboardEntry = {
  playerId: string;
  points: string;
  rank: number;
};

type Leaderboard = {
  top: LeaderboardEntry[];
  player: LeaderboardEntry | null;
};

type RankedRow = Omit<LeaderboardEntry, 'rank'> & { rank: string; inTop: boolean };

@Injectable()
export class TournamentService {
  constructor(private readonly database: DatabaseService) {}

  async settle(bet: {
    betId: string;
    playerId: string;
    winAmount: string;
    settledAt: string;
  }, rate: string): Promise<void> {
    await this.database.pool.query(
      `INSERT INTO tournament_bets (bet_id, player_id, points, settled_at)
       VALUES ($1, $2, $3::numeric * $4::numeric, $5)
       ON CONFLICT (bet_id) DO NOTHING`,
      [bet.betId, bet.playerId, bet.winAmount, rate, bet.settledAt],
    );
  }

  async rollback(betId: string): Promise<void> {
    await this.database.pool.query(
      `INSERT INTO tournament_bets (bet_id, rolled_back)
       VALUES ($1, true)
       ON CONFLICT (bet_id) DO UPDATE SET rolled_back = true
       WHERE NOT tournament_bets.rolled_back`,
      [betId],
    );
  }

  async leaderboard(playerId: string | null): Promise<Leaderboard> {
    const { rows } = await this.database.pool.query<RankedRow>(
      `WITH scores AS (
         SELECT player_id, SUM(points) AS points
         FROM tournament_bets
         WHERE NOT rolled_back AND points > 0
         GROUP BY player_id
       ), ranked AS (
         SELECT player_id, points,
                RANK() OVER (ORDER BY points DESC) AS rank,
                ROW_NUMBER() OVER (ORDER BY points DESC, player_id COLLATE "C") AS list_order
         FROM scores
       )
       SELECT player_id AS "playerId", trim_scale(points)::text AS points,
              rank, list_order <= 100 AS "inTop"
       FROM ranked
       WHERE list_order <= 100 OR player_id = $1
       ORDER BY list_order`,
      [playerId],
    );

    const result: Leaderboard = { top: [], player: null };
    for (const { rank, inTop, ...row } of rows) {
      const entry = { ...row, rank: Number(rank) };
      if (inTop) result.top.push(entry);
      if (entry.playerId === playerId) result.player = entry;
    }
    return result;
  }
}
