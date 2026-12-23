// Recebe o audio gravado no app e devolve o texto. A chave fica so na Vercel (GEMINI_API_KEY).
const NOMES=['Calha beiral','Calha interna','Rufo','Pingadeira','Rufo pingadeira','Condutor','Revestimento','Suporte de calha','Cola PU','Parafuso','Mão de obra','chapa','metros','zona sul','zona norte'];
module.exports=async(req,res)=>{
  const erro=(c,m)=>res.status(c).json({erro:m});
  if(req.method!=='POST')return erro(405,'Use o app para enviar o áudio.');
  const origem=req.headers.origin;
  if(origem&&new URL(origem).host!==req.headers.host)return erro(403,'Acesso não permitido.');
  const chave=(process.env.GEMINI_API_KEY||'').trim();
  if(!chave)return erro(503,'Falta colar a chave do Google na Vercel.');
  const {audio,tipo}=req.body||{};
  if(!audio)return erro(400,'Não chegou áudio.');
  const mime=String(tipo).startsWith('audio/webm')?'audio/webm':'audio/m4a';
  let r,d;
  for(const modelo of ['gemini-transcribe-1','gemini-3.5-transcribe']){
    r=await fetch('https://generativelanguage.googleapis.com/v1beta/interactions',{method:'POST',
      headers:{'x-goog-api-key':chave,'Content-Type':'application/json'},
      body:JSON.stringify({model:modelo,input:[{type:'audio',data:audio,mime_type:mime}],
        generation_config:{transcription_config:{language_codes:['pt-BR'],custom_vocabulary:NOMES}}})});
    d=await r.json().catch(()=>({}));
    if(r.status!==404)break;
  }
  if(!r.ok){
    console.error('Google',r.status,JSON.stringify(d).slice(0,500));
    if(r.status===429)return erro(429,'Acabou a cota grátis do Google por agora. Tente mais tarde.');
    return erro(502,'O Google recusou o áudio (erro '+r.status+'): '+String(d.error?.message||'').slice(0,160));
  }
  const texto=(d.output_text||(d.steps||[]).flatMap(s=>s.content||[]).map(c=>c.type==='text'?c.text:'').join(' ')).trim();
  if(!texto)return erro(502,'O Google não devolveu texto. Grave de novo.');
  res.status(200).json({texto});
};
