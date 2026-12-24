// Recebe o texto falado e devolve os itens do orcamento. A chave fica so na Vercel (GEMINI_API_KEY).
const PRODUTOS={'Calha beiral':[30,40],'Calha interna':[50,60,70],'Rufo':[30,35,120],'Pingadeira':[30,35],'Rufo pingadeira':[50,60,70],'Condutor':[35,40,50],'Revestimento (parede)':[120],'Retirar calha velha, remover e recolocar telhas':[],'Chaminé de zinco':[],'Pingadeira moldurada':[],'Remoção de telhado':[],'Instalação de telhas novas':[],'Instalação de gesso estruturado':[],'Instalação de gesso aramado':[]};
const REGRAS=`Você monta orçamentos de uma empresa de calhas. Leia o texto ditado e devolva os dados.
Produtos e chapas que existem: ${Object.entries(PRODUTOS).map(([n,c])=>n+(c.length?' (chapas '+c.join(', ')+')':' (sem chapa)')).join('; ')}.
Regras:
- Use só o que foi dito. Nunca invente item, chapa ou quantidade.
- Se a pessoa se corrigir, vale o que ela disse por último (ex.: "dois rufos, três rufos" = 3). Se disser "mais", some.
- Repetir o nome de um item sem dar nova quantidade não cria item novo.
- Se a correção formar um item que não existe na chapa dita e a primeira versão existir (ex.: "calha de beiral interna" na chapa 30), use o que existe e explique em "duvida".
- Se o item não tiver chapa dita, use a última chapa falada quando ela existir para o produto e avise em "duvida"; senão chapa 0.
- Se disserem uma chapa que não existe para o produto, mantenha a chapa dita e explique em "duvida".
- quantidade 0 quando não foi dita. Metros para calhas, rufos, pingadeiras, condutor, revestimento, pingadeira moldurada, telhado, telhas e gesso; unidades para os outros.
- "Retirar calha velha, remover e recolocar telhas": use quando falarem em tirar a calha velha e/ou tirar e devolver (recolocar) as telhas. "Remoção de telhado": tirar o telhado, sem devolver. "Instalação de telhas novas": colocar telhas novas. Calha nova é cobrada à parte, só se for dita.
- "Pingadeira moldurada" é diferente de "Pingadeira". Chaminé (de zinco) sem número = quantidade 1.
- "forro", "gesso" e "forro de gesso" são a mesma coisa, falem como falarem. Com "estruturado" = "Instalação de gesso estruturado"; com "aramado" = "Instalação de gesso aramado". Se não disserem qual dos dois, use "Instalação de gesso estruturado" e escreva em "duvida": "Estruturado ou aramado?".
- Procure na lista o serviço pelo SENTIDO, não pelas palavras exatas: a pessoa fala de jeitos diferentes, abrevia e usa apelidos (ex.: "forro de gesso aramado", "destelhar" = remoção de telhado, "telhado novo" = instalação de telhas novas). Se só um item da lista combina, use-o. Se mais de um combina ou há dúvida, use o mais provável e escreva em "duvida" o que foi dito. Só vai para nao_entendido o que não tem nada parecido na lista.
- valor: preço em reais dito pela pessoa, SOMENTE para "Chaminé de zinco" (preço de cada chaminé) e "Pingadeira moldurada" (preço do metro). Não dito, ou outro item = 0. Preço nunca é quantidade nem chapa.
- Número de casa, endereço, CEP ou telefone nunca é quantidade nem chapa.
- cliente: só o nome. bairro: bairro ou zona, se dito. telefone: só se disserem o telefone do cliente. Vazio quando não dito.
- duvida: frase curta em português, ou vazio. nao_entendido: serviços ou materiais citados que não estão na lista.`;
const texto={type:'string'};
const ESQUEMA={type:'object',properties:{cliente:texto,bairro:texto,telefone:texto,
  itens:{type:'array',items:{type:'object',properties:{produto:{type:'string',enum:Object.keys(PRODUTOS)},chapa:{type:'integer'},quantidade:{type:'number'},valor:{type:'number'},duvida:texto},required:['produto','chapa','quantidade','valor','duvida']}},
  nao_entendido:{type:'array',items:texto}},required:['cliente','bairro','telefone','itens','nao_entendido']};
const reserva=require('./_reserva');
module.exports=async(req,res)=>{
  const erro=(c,m)=>res.status(c).json({erro:m});
  if(req.method!=='POST')return erro(405,'Use o app para montar o orçamento.');
  const origem=req.headers.origin;
  if(origem&&new URL(origem).host!==req.headers.host)return erro(403,'Acesso não permitido.');
  const chave=(process.env.GEMINI_API_KEY||'').trim();
  if(!chave)return erro(503,'Falta colar a chave do Google na Vercel.');
  const falado=String((req.body||{}).texto||'').slice(0,6000);
  if(!falado)return erro(400,'Não chegou texto.');
  let r,d;
  let semVoz=false;
  const daReserva=async()=>{
    const x=await reserva('/montar',{regras:REGRAS,texto:falado,esquema:ESQUEMA},25000);
    semVoz=!!x?.acabou;
    const o=x&&x.dados;
    return o&&Array.isArray(o.itens)&&o.itens.length?(res.status(200).json(o),true):false;
  };
  // Cada IA tem um prazo; se travar ou falhar, tenta a reserva.
  for(const [modelo,prazo] of [['gemini-3.8-flash',12000],['gemini-3.5-flash-lite',15000]]){
    try{
      r=await fetch('https://generativelanguage.googleapis.com/v1beta/interactions',{method:'POST',signal:AbortSignal.timeout(prazo),
        headers:{'x-goog-api-key':chave,'Content-Type':'application/json'},
        body:JSON.stringify({model:modelo,system_instruction:REGRAS,input:falado,
          response_format:{type:'text',mime_type:'application/json',schema:ESQUEMA}})});
      d=await r.json();
    }catch(e){console.error('Google',modelo,e.name);r=null;continue}
    if(![404,429,500,502,503,504].includes(r.status))break;
  }
  if((!r||!r.ok)&&await daReserva())return;
  if(!r)return erro(504,'O Google demorou demais para responder. Toque em Tentar de novo.');
  if(!r.ok){
    console.error('Google',r.status,JSON.stringify(d).slice(0,500));
    if(r.status===429&&semVoz)return res.status(429).json({erro:'A voz acabou por hoje.',acabou:true});
    if(r.status===429)return erro(429,'Acabou a cota grátis do Google por agora. Tente mais tarde.');
    return erro(502,'O Google não conseguiu montar o orçamento (erro '+r.status+'): '+String(d.error?.message||'').slice(0,160));
  }
  const saida=d.output_text||(d.steps||[]).filter(s=>s.type!=='thought').flatMap(s=>s.content||[]).map(c=>c.type==='text'?c.text:'').join('');
  try{
    const o=JSON.parse(saida);
    if(!Array.isArray(o.itens))throw 0;
    res.status(200).json(o);
  }catch(e){if(!await daReserva())erro(502,'Não entendi a resposta do Google. Toque em Tentar de novo.')}
};
