-- Update backend display messages only; do not rename tables, fields or stored trip names.
begin;
do $$
declare routine record;
begin
 for routine in
  select p.oid from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.prokind='f'
   and p.proname in ('create_room','update_room','save_item','delete_item','create_invite','join_room','manage_member','review_join_request')
   and p.prosrc like '%旅程%'
 loop
  execute replace(pg_catalog.pg_get_functiondef(routine.oid),'旅程','旅途');
 end loop;
end $$;
notify pgrst, 'reload schema';
commit;
