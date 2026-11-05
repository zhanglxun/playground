-- 规划 1.14.0 M1：挥杆日志的 zone 放宽，给新钓场（沉船礁、发光湾……）留位置。
--
-- 原来只允许 4 片深度水域。新钓场会写出新的 zone 值，客户端每 10 条一批上传，
-- 一批里只要有一条不合规，整批都会被拒收（留在本机队列里重发，但永远发不成）。
-- 先执行这条迁移，再发带新钓场的客户端。已有的行不受影响（它们都满足新规则）。
--
-- 新规则与 collection_entries 的 id 约束同风格：小写字母开头，小写字母、数字、连字符，最长 32。

alter table public.fishing_casts
  drop constraint if exists fishing_casts_zone_check;

alter table public.fishing_casts
  add constraint fishing_casts_zone_check
  check (zone ~ '^[a-z][a-z0-9-]{0,31}$');
