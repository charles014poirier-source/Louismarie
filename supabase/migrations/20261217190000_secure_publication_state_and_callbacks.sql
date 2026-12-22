-- Publication sécurisée : suivi des identifiants, raison des échecs, anti-rejeu des appels.
--
-- ÉTAT : migration DÉJÀ APPLIQUÉE au projet « Louis Marie test » le 17 décembre 2026, hors
-- CLI. NE PAS LA RÉEXÉCUTER : les colonnes, la table et les fonctions existent déjà (les
-- `alter table … add column` sans `if not exists` échoueraient).
--
-- Copie de suivi, issue de l'archive « louismarie-publication-securisee ». Le backend est écrit
-- et déployé hors de ce dépôt : en cas d'évolution, remplacer cette copie et mettre à jour
-- `lib/publication-contract.mjs` (le port testable de ces règles) et les tests.
--
-- Ce que fait cette migration :
--   - site_state : publication_id, github_run_id, cloudflare_deployment_id (les trois
--     identifiants d'une publication : demande, exécution GitHub, déploiement Cloudflare) et
--     last_deploy_detail (raison d'un échec, 300 caractères au plus) ;
--   - deploy_callback_nonces : un nonce par appel signé, jamais deux fois ;
--   - claim_publication, mark_publication_dispatch_failed, record_deploy_callback : réservées
--     à la clé de service (fonctions `publish` et `deploy-status`), inaccessibles aux comptes.

alter table public.site_state
  add column publication_id uuid,
  add column github_run_id text,
  add column cloudflare_deployment_id text,
  add column last_deploy_detail text check(char_length(last_deploy_detail)<=300);
create table public.deploy_callback_nonces (
  nonce text primary key check(nonce ~ '^[0-9a-f]{32}$'),
  seen_at timestamptz not null default now()
);
create index deploy_callback_nonces_seen_at_idx on public.deploy_callback_nonces(seen_at);
alter table public.deploy_callback_nonces enable row level security;
revoke all on public.deploy_callback_nonces from public,anon,authenticated;
grant select,insert,delete on public.deploy_callback_nonces to service_role;

create function public.claim_publication(p_id uuid)
returns text language plpgsql security invoker set search_path='' as $$
declare s public.site_state%rowtype;
begin
  if p_id is null then return 'invalid'; end if;
  select * into s from public.site_state where id=1 for update;
  if not found then return 'missing'; end if;
  if s.publication_id=p_id then
    if s.last_deploy_status in ('requested','building') then return 'duplicate'; end if;
    return 'finished';
  end if;
  if s.last_deploy_status='building' or (s.last_deploy_status='requested' and coalesce(s.publish_requested_at,now())>now()-interval '40 minutes') then return 'busy'; end if;
  if s.publish_requested_at>now()-interval '60 seconds' then return 'rate_limited'; end if;
  update public.site_state set publication_id=p_id,publish_requested_at=now(),last_deploy_status='requested',github_run_id=null,cloudflare_deployment_id=null,last_deploy_detail=null where id=1;
  return 'claimed';
end $$;

create function public.mark_publication_dispatch_failed(p_id uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.site_state set last_deploy_status='failed',last_deploy_detail='GitHub a refusé la demande de publication.' where id=1 and publication_id=p_id and last_deploy_status='requested' and github_run_id is null;
  return found;
end $$;

create function public.record_deploy_callback(p_nonce text,p_id uuid,p_status text,p_run_id text,p_deployment_id text,p_finished_at timestamptz,p_detail text)
returns text language plpgsql security invoker set search_path='' as $$
declare s public.site_state%rowtype;
begin
  if p_nonce is null or p_nonce !~ '^[0-9a-f]{32}$' or p_id is null or p_status is null or p_status not in ('building','success','failed') or p_run_id is null or p_run_id !~ '^[0-9]{1,24}$' or (p_deployment_id is not null and p_deployment_id !~ '^[A-Za-z0-9-]{8,64}$') or char_length(p_detail)>300 then return 'invalid'; end if;
  if p_status='success' and (p_deployment_id is null or p_finished_at is null or p_finished_at>now()+interval '5 minutes') then return 'invalid'; end if;
  delete from public.deploy_callback_nonces where seen_at<now()-interval '11 minutes';
  insert into public.deploy_callback_nonces(nonce) values(p_nonce) on conflict do nothing;
  if not found then return 'replay'; end if;
  select * into s from public.site_state where id=1 for update;
  if not found or s.publication_id is distinct from p_id then return 'stale'; end if;
  if s.github_run_id is not null and s.github_run_id<>p_run_id then return 'wrong_run'; end if;
  if s.last_deploy_status in ('success','failed') then
    if s.last_deploy_status=p_status and s.github_run_id=p_run_id and (p_deployment_id is null or s.cloudflare_deployment_id=p_deployment_id) then return 'duplicate'; end if;
    return 'finished';
  end if;
  if p_status='building' and s.last_deploy_status in ('requested','building') then
    update public.site_state set last_deploy_status='building',github_run_id=p_run_id where id=1;
    return 'accepted';
  end if;
  if s.last_deploy_status<>'building' or s.github_run_id is distinct from p_run_id then return 'wrong_transition'; end if;
  if p_status='success' and p_finished_at<s.publish_requested_at then return 'invalid'; end if;
  update public.site_state set
    last_deploy_status=p_status,
    github_run_id=p_run_id,
    cloudflare_deployment_id=coalesce(p_deployment_id,cloudflare_deployment_id),
    last_deploy_detail=case when p_status='failed' then p_detail else null end,
    last_published_at=case when p_status='success' then p_finished_at else last_published_at end,
    published_snapshot_at=case when p_status='success' then s.publish_requested_at else published_snapshot_at end,
    last_deploy_id=case when p_status='success' then p_deployment_id else last_deploy_id end
  where id=1;
  return 'accepted';
end $$;

revoke all on function public.claim_publication(uuid),public.mark_publication_dispatch_failed(uuid),public.record_deploy_callback(text,uuid,text,text,text,timestamptz,text) from public,anon,authenticated;
grant execute on function public.claim_publication(uuid),public.mark_publication_dispatch_failed(uuid),public.record_deploy_callback(text,uuid,text,text,text,timestamptz,text) to service_role;
