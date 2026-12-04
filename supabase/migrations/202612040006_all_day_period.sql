-- Add all-day scheduling while preserving existing itinerary records.
begin;
alter table public.itinerary_items drop constraint valid_time_period;
alter table public.itinerary_items add constraint valid_time_period
 check (time_period is null or time_period in ('整日','清晨','上午','中午','下午','晚上','深夜'));
commit;
