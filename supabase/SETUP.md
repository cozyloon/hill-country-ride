# Online leaderboard setup

The game works without this: scores then stay on each player's device. To share one leaderboard, use a free Supabase project. It takes about ten minutes.

1. Create a project at https://supabase.com/dashboard. Any region works; Mumbai or Singapore is closest to Sri Lanka.
2. Open **Authentication → Sign In / Providers** and turn on **Allow anonymous sign-ins**. Save.
3. Open **SQL Editor**, paste all of [`schema.sql`](schema.sql) and press **Run**. It should report success. Running it again is safe and keeps existing scores.
4. Open **Project Settings → API Keys** and copy the **publishable** key (or the older `anon` key). Copy the **Project URL** too, which looks like `https://abcdefgh.supabase.co`.
5. Put both in `js/config.js`:

   ```js
   export const SUPABASE_URL = 'https://abcdefgh.supabase.co';
   export const SUPABASE_KEY = 'sb_publishable_...';
   ```

   The publishable key is meant to be public. **Never put the `secret` or `service_role` key here**: anyone could read it and change your database.
6. Finish a ride and save a score. The table should no longer say "Scores saved on this device".

Anonymous sign-ins are limited per IP address by Supabase (30 an hour by default). If a whole classroom plays on one connection, raise the limit under **Authentication → Rate Limits**. Supabase also recommends turning on CAPTCHA for anonymous sign-ins, but this game does not send CAPTCHA tokens, so leave it off.

## How it is protected

- Both tables have row level security on and no policies, so nobody can read or write them directly.
- `start_ride()` gives a one-use ticket and records the start time.
- `submit_ride()` takes counts, not a score. It refuses impossible values and any ride longer than the time that really passed, then works out the score itself and keeps the player's best.
- `get_leaderboard()` returns the top 20 and the caller's own place, without player ids.

This stops casual cheating. It cannot prove a ride was real: someone who studies the code could still send believable numbers after waiting long enough.

## Looking after it

Remove a rude nickname in the SQL editor: `delete from public.scores where nickname = 'the name';`

Free projects pause after about a week without use. If that happens, players fall back to device scores until you press **Restore** in the dashboard.
