-- 挥杆日志补"是否鱼汛"：鱼汛钓点鱼多、上钩快，成功率要和普通钓点分开看。
-- 旧行都是鱼汛上线前或普通钓点记的，默认 false。先执行本迁移，再发新版本客户端
-- （新客户端带这一列上传，表上没有列会整批被拒；被拒的记录会留在本机队列里重发）。
alter table public.fishing_casts
  add column frenzy boolean not null default false;
