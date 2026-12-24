// Voz reserva (Cloudflare). So entra quando o Google falha. Sem RESERVA_SENHA na Vercel, nada muda.
// Senha cadastrada na Vercel em 24/12 (este envio republica o app).
const URL_RESERVA='https://vbc-reserva.uzyvida.workers.dev';
module.exports=async(rota,corpo,prazo)=>{
  const senha=(process.env.RESERVA_SENHA||'').trim();
  if(!senha)return null;
  try{
    const r=await fetch(URL_RESERVA+rota,{method:'POST',signal:AbortSignal.timeout(prazo),
      headers:{'x-senha':senha,'Content-Type':'application/json'},body:JSON.stringify(corpo)});
    const d=await r.json();
    if(r.status===429)return {acabou:true}; // limite diario da reserva
    if(!r.ok){console.error('Reserva',rota,r.status,d.erro);return null}
    return d;
  }catch(e){console.error('Reserva',rota,e.message);return null}
};
