import { createClient } from '@supabase/supabase-js';
const env = (import.meta as unknown as { env: Record<string, string> }).env;
const publicKey = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY;
export const supabase = env.VITE_SUPABASE_URL && publicKey ? createClient(env.VITE_SUPABASE_URL, publicKey) : null;
export type Room = { id: string; name: string; start_date: string; end_date: string; timezone: string; owner_id: string; theme?: string };
export type Item = { id: string; room_id: string; name: string; date: string; start_time: string | null; end_time: string | null; time_period?: string | null; category: string; location: string; notes: string; position?: number; version: number; updated_at: string; updated_by: string; deleted_at?: string | null };
export type Member = { user_id: string; nickname: string; role: string };
export { dates, sorted } from './itinerary';
