// Fonction `publish` — copie de référence de la fonction DÉPLOYÉE (archive du 17 décembre
// 2026). Elle n'est ni compilée ni déployée depuis ce dépôt : le backend est écrit et
// déployé hors de ce projet. En cas d'évolution, remplacer cette copie et mettre à jour
// `lib/publication-contract.mjs` (port testable) et les tests. Aucun secret ici : tout vient
// des secrets de la fonction (Supabase).
// Code Deno : exclu de la compilation TypeScript du site (tsconfig.json).

import { createClient } from 'npm:@supabase/supabase-js@2.120.1';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const defaultOrigins=['https://louismarie.pages.dev','http://localhost:4173','http://localhost:3000'];
const origins=new Set([...defaultOrigins,...(Deno.env.get('PUBLISH_ALLOWED_ORIGINS')??'').split(',').map(s=>s.trim()).filter(Boolean)]);
Deno.serve(async (req:Request)=>{
  const origin=req.headers.get('origin');
  const cors:Record<string,string>={'Vary':'Origin','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version','Cache-Control':'no-store'};
  if(origin&&origins.has(origin)) cors['Access-Control-Allow-Origin']=origin;
  const json=(status:number,value:unknown)=>new Response(JSON.stringify(value),{status,headers:{...cors,'Content-Type':'application/json'}});
  if(origin&&!origins.has(origin)) return json(403,{error:'origin_not_allowed'});
  if(req.method==='OPTIONS') return new Response(null,{status:204,headers:cors});
  if(req.method!=='POST') return json(405,{error:'method_not_allowed'});
  try {
    const url=Deno.env.get('SUPABASE_URL'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if(!url||!service) return json(503,{error:'not_configured'});
    const bearer=req.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if(!bearer) return json(401,{error:'unauthorized'});
    const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    const {data:{user},error:authError}=await admin.auth.getUser(bearer);
    if(authError||!user) return json(401,{error:'unauthorized'});
    if(user.is_anonymous||user.app_metadata?.role!=='admin') return json(403,{error:'forbidden'});
    const github=Deno.env.get('GITHUB_PUBLISH_TOKEN')?.trim(),callbackSecret=Deno.env.get('DEPLOY_STATUS_SECRET');
    if(!github||!callbackSecret||new TextEncoder().encode(callbackSecret).length<32) return json(503,{error:'publication_not_configured'});
    const raw=await req.text();
    if(raw.length>2048) return json(413,{error:'payload_too_large'});
    let body;try{body=JSON.parse(raw)}catch{return json(400,{error:'invalid_publication_id'})}
    const id=typeof body?.publication_id==='string'?body.publication_id.toLowerCase():'';
    if(!UUID.test(id)) return json(400,{error:'invalid_publication_id'});
    const {data:claim,error:claimError}=await admin.rpc('claim_publication',{p_id:id});
    if(claimError) return json(500,{error:'state_unwritable'});
    if(claim==='duplicate') return json(200,{publication_id:id,status:'requested'});
    if(claim==='rate_limited') return json(429,{error:'publication_rate_limited'});
    if(claim==='busy'||claim==='finished') return json(409,{error:claim==='busy'?'publication_in_progress':'publication_already_finished'});
    if(claim!=='claimed') return json(500,{error:'state_unwritable'});
    let dispatched:Response;
    try{
      dispatched=await fetch('https://api.github.com/repos/charles014poirier-source/Louismarie/actions/workflows/publish.yml/dispatches',{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{authorization:'Bearer '+github,accept:'application/vnd.github+json','content-type':'application/json','user-agent':'louismarie-publish'},body:JSON.stringify({ref:'main',inputs:{publication_id:id}})});
    }catch{
      // The request may have been accepted remotely: do not dispatch a second time.
      return json(502,{error:'github_dispatch_uncertain',publication_id:id,status:'requested'});
    }
    if(!dispatched.ok){
      // A server-side error can be ambiguous; retain the request rather than double-dispatch.
      if(dispatched.status<500){
        const {error}=await admin.rpc('mark_publication_dispatch_failed',{p_id:id});
        if(error) return json(500,{error:'state_unwritable'});
      }
      return json(502,{error:'github_unreachable',publication_id:id});
    }
    return json(200,{publication_id:id,status:'requested'});
  }catch{return json(500,{error:'internal_error'})}
});
