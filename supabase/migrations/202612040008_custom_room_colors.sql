-- Accept both existing named palettes and custom six-digit HEX colors.
begin;
alter table public.rooms drop constraint rooms_theme_check;
alter table public.rooms add constraint rooms_theme_check
 check(theme in ('forest','ocean','sunset','rose','lavender','slate') or theme ~* '^#[0-9a-f]{6}$');
commit;
