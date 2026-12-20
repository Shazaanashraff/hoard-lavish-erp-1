// Public by design: the project URL and the public (anon) key, the same ones the POS ships with.
// Never put a service-role key here. The database decides what this login can do: a read-only
// viewer device (migration 026) can read, and every write is refused.
export const SUPABASE_URL = 'https://bqbmveiiyozsmnjvqucm.supabase.co';
export const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJxYm12ZWlpeW96c21uanZxdWNtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzExMzYxNTksImV4cCI6MjA4NjcxMjE1OX0.gGJZt_gMnDvD2LQUlk4X2Y2kLsLLEmMsYtwrfjmz3f8';
export const SCHEMA = 'public';
