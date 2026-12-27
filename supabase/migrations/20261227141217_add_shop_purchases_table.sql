/*
# Create shop_purchases table (energy shop)

1. New Tables
- `shop_purchases`: stores items bought with in-game energy.
  - `id` (uuid, primary key, default gen_random_uuid())
  - `profile_id` (uuid, not null, references profiles.id)
  - `item_id` (text, not null) — shop item identifier, e.g. 'drill_turbo'
  - `item_kind` (text, not null, check in ('upgrade','tool','cosmetic'))
  - `cost` (integer, not null, >= 0) — energy paid
  - `created_at` (timestamptz, default now())

2. Security
- Enable RLS on `shop_purchases`.
- Owner-scoped policies for authenticated (read own, insert own).
- Grants: SELECT/INSERT for authenticated; SELECT/INSERT/UPDATE for service_role (edge function deducts energy on profiles and inserts purchase rows).
- Profiles: grant UPDATE(energy) to service_role so the edge function can deduct energy server-side.
*/

CREATE TABLE IF NOT EXISTS public.shop_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  item_id text NOT NULL,
  item_kind text NOT NULL CHECK (item_kind IN ('upgrade','tool','cosmetic')),
  cost integer NOT NULL CHECK (cost >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shop_purchases_profile ON public.shop_purchases (profile_id);

ALTER TABLE public.shop_purchases ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.shop_purchases TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.shop_purchases TO service_role;
GRANT UPDATE (energy) ON public.profiles TO service_role;

DROP POLICY IF EXISTS "Users can view own shop purchases" ON public.shop_purchases;
CREATE POLICY "Users can view own shop purchases"
ON public.shop_purchases FOR SELECT
TO authenticated
USING (auth.uid() = profile_id);

DROP POLICY IF EXISTS "Users can insert own shop purchases" ON public.shop_purchases;
CREATE POLICY "Users can insert own shop purchases"
ON public.shop_purchases FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = profile_id);
