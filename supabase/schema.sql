-- Sereno · esquema de la nube (Supabase / PostgreSQL)
-- Pégalo entero en Supabase → SQL Editor → New query → Run.
-- Se puede ejecutar más de una vez sin romper nada.

-- ---------- Tablas ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text,
  email text,
  updated_at timestamptz not null default now()
);

-- Copia de seguridad personal de cada usuario (sincroniza sus dispositivos)
create table if not exists public.user_data (
  user_id uuid primary key references auth.users on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Proyectos compartidos: la estructura (objetivos, requisitos, tareas) la mantiene el dueño
create table if not exists public.shared_projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  code text not null unique check (char_length(code) >= 10),
  title text,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.members (
  project_id uuid not null references public.shared_projects on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

-- Avance de cada participante: una fila por tarea o paso completado
create table if not exists public.progress (
  project_id uuid not null,
  user_id uuid not null default auth.uid(),
  item text not null,
  done boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (project_id, user_id, item),
  foreign key (project_id, user_id) references public.members (project_id, user_id) on delete cascade
);

-- ---------- Funciones auxiliares (evitan recursión en las políticas) ----------
create or replace function public.is_member(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where project_id = pid and user_id = auth.uid());
$$;

create or replace function public.is_owner(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from shared_projects where id = pid and owner_id = auth.uid());
$$;

create or replace function public.shares_project_with(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from members a join members b on a.project_id = b.project_id
    where a.user_id = auth.uid() and b.user_id = uid
  );
$$;

-- Unirse con el código del enlace. Devuelve el id del proyecto.
create or replace function public.join_project(invite text) returns uuid
language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  if auth.uid() is null then raise exception 'Inicia sesión para unirte'; end if;
  select id into pid from shared_projects where code = invite;
  if pid is null then raise exception 'El enlace no es válido o el proyecto ya no se comparte'; end if;
  insert into members (project_id, user_id, role) values (pid, auth.uid(), 'member')
    on conflict (project_id, user_id) do nothing;
  return pid;
end;
$$;

revoke all on function public.join_project(text) from public, anon;
grant execute on function public.join_project(text) to authenticated;

-- ---------- Seguridad por filas ----------
alter table public.profiles enable row level security;
alter table public.user_data enable row level security;
alter table public.shared_projects enable row level security;
alter table public.members enable row level security;
alter table public.progress enable row level security;

drop policy if exists "perfil propio o de compañeros" on public.profiles;
create policy "perfil propio o de compañeros" on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_project_with(id));
drop policy if exists "crear mi perfil" on public.profiles;
create policy "crear mi perfil" on public.profiles for insert to authenticated with check (id = auth.uid());
drop policy if exists "editar mi perfil" on public.profiles;
create policy "editar mi perfil" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "mis datos" on public.user_data;
create policy "mis datos" on public.user_data for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "ver proyectos donde participo" on public.shared_projects;
create policy "ver proyectos donde participo" on public.shared_projects for select to authenticated
  using (owner_id = auth.uid() or public.is_member(id));
drop policy if exists "crear proyecto propio" on public.shared_projects;
create policy "crear proyecto propio" on public.shared_projects for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists "editar proyecto propio" on public.shared_projects;
create policy "editar proyecto propio" on public.shared_projects for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "borrar proyecto propio" on public.shared_projects;
create policy "borrar proyecto propio" on public.shared_projects for delete to authenticated using (owner_id = auth.uid());

drop policy if exists "ver participantes" on public.members;
create policy "ver participantes" on public.members for select to authenticated using (public.is_member(project_id));
drop policy if exists "el dueño se registra" on public.members;
create policy "el dueño se registra" on public.members for insert to authenticated
  with check (user_id = auth.uid() and role = 'owner' and public.is_owner(project_id));
drop policy if exists "salir o expulsar" on public.members;
create policy "salir o expulsar" on public.members for delete to authenticated
  using (user_id = auth.uid() or public.is_owner(project_id));

drop policy if exists "ver avance" on public.progress;
create policy "ver avance" on public.progress for select to authenticated
  using (user_id = auth.uid() or public.is_owner(project_id));
drop policy if exists "marcar mi avance" on public.progress;
create policy "marcar mi avance" on public.progress for insert to authenticated
  with check (user_id = auth.uid() and public.is_member(project_id));
drop policy if exists "cambiar mi avance" on public.progress;
create policy "cambiar mi avance" on public.progress for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member(project_id));
drop policy if exists "borrar mi avance" on public.progress;
create policy "borrar mi avance" on public.progress for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on public.profiles, public.user_data, public.shared_projects, public.members, public.progress to authenticated;
