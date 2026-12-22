// Fonction `deploy-status` — copie de référence de la fonction DÉPLOYÉE (archive du 17
// décembre 2026). Elle n'est ni compilée ni déployée depuis ce dépôt : le backend est écrit et
// déployé hors de ce projet. En cas d'évolution, remplacer cette copie et mettre à jour
// `lib/publication-contract.mjs` (port testable) et les tests. Aucun secret ici : tout vient
// des secrets de la fonction (Supabase).
// Code Deno : exclu de la compilation TypeScript du site (tsconfig.json).

import { createClient } from 'npm:@supabase/supabase-js@2.120.1';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const encode=(s:string)=>new TextEncoder().encode(s);
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async(req:Request)=>{
  if(req.method!=='POST') return json(405,{error:'method_not_allowed'});
  try{
    const secret=Deno.env.get('DEPLOY_STATUS_SECRET'),url=Deno.env.get('SUPABASE_URL'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if(!secret||encode(secret).length<32||!url||!service) return json(503,{error:'publication_not_configured'});
    const t=req.headers.get('x-lma-timestamp')??'',nonce=req.headers.get('x-lma-nonce')??'',signature=req.headers.get('x-lma-signature')??'';
    const unauthorized=()=>json(401,{error:'unauthorized'});
    if(!/^\d{10,12}$/.test(t)||Math.abs(Math.floor(Date.now()/1000)-Number(t))>300||! /^[0-9a-f]{32}$/.test(nonce)||! /^sha256=[0-9a-f]{64}$/.test(signature)) return unauthorized();
    if(Number(req.headers.get('content-length')??0)>16384) return json(413,{error:'payload_too_large'});
    const raw=new Uint8Array(await req.arrayBuffer());
    if(raw.length>16384) return json(413,{error:'payload_too_large'});
    const prefix=encode(t+'.'+nonce+'.');
    const signed=new Uint8Array(prefix.length+raw.length);signed.set(prefix);signed.set(raw,prefix.length);
    const key=await crypto.subtle.importKey('raw',encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
    const sig=Uint8Array.from(signature.slice(7).match(/.{2}/g)!.map(x=>parseInt(x,16)));
    if(!await crypto.subtle.verify('HMAC',key,sig,signed)) return unauthorized();
    let p;try{p=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))}catch{return json(400,{error:'invalid_payload'})}
    const id=typeof p?.publication_id==='string'?p.publication_id.toLowerCase():'',status=p?.status;
    const run=p?.github?.run_id,dep=p?.cloudflare?.deployment_id??null,detail=p?.detail??null,finish=p?.finished_at??null;
    const invalid=()=>json(400,{error:'invalid_payload'});
    if(!UUID.test(id)||!['building','success','failed'].includes(status)||typeof run!=='string'||! /^\d{1,24}$/.test(run)) return invalid();
    if(p.trigger!=null&&p.trigger!=='workflow_dispatch'||p.github?.workflow!=null&&p.github.workflow!=='publish.yml'||p.cloudflare?.project!=null&&p.cloudflare.project!=='louismarie') return invalid();
    if(dep!==null&&(typeof dep!=='string'||! /^[A-Za-z0-9-]{8,64}$/.test(dep))) return invalid();
    if(detail!==null&&(typeof detail!=='string'||detail.length>300)) return invalid();
    if(finish!==null&&(typeof finish!=='string'||!Number.isFinite(Date.parse(finish)))) return invalid();
    if(status==='success'&&(!dep||!finish||! /^[a-f0-9]{64}$/i.test(p.content_hash??'')||! /^[a-f0-9]{64}$/i.test(p.snapshot_hash??''))) return invalid();
    const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    const {data:decision,error}=await admin.rpc('record_deploy_callback',{p_nonce:nonce,p_id:id,p_status:status,p_run_id:run,p_deployment_id:dep,p_finished_at:finish,p_detail:detail});
    if(error) return json(500,{error:'state_unwritable'});
    if(decision==='replay') return unauthorized();
    if(decision==='invalid') return invalid();
    if(decision!=='accepted'&&decision!=='duplicate') return json(409,{error:decision??'state_conflict'});
    return json(200,{ok:true,publication_id:id,status});
  }catch{return json(500,{error:'internal_error'})}
});
