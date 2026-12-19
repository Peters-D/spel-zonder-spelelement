-- Anonymous Supabase Auth sessions use the authenticated database role.
-- These grants allow PostgREST access; the existing RLS policies still decide
-- which rooms and room_players rows each user may read or change.
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rooms, public.room_players TO authenticated;
