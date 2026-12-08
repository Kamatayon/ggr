CREATE TABLE IF NOT EXISTS tournament_bets (
    bet_id text PRIMARY KEY,
    player_id text,
    points numeric,
    settled_at timestamptz,
    rolled_back boolean NOT NULL DEFAULT false,
    CHECK (
        (player_id IS NOT NULL AND points IS NOT NULL AND points >= 0 AND settled_at IS NOT NULL)
        OR (rolled_back AND player_id IS NULL AND points IS NULL AND settled_at IS NULL)
    )
);
