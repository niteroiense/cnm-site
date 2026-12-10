// Página de UMA atividade: /atividade/<id>/ (rewrite no vercel.json).
// Monta a página na hora do acesso, com o visual do site (modelo gerado no
// build em /_modelos/atividade.html) e as etiquetas de prévia (og:) que o
// WhatsApp lê. Só atividades abertas aparecem: é o que a chave pública lê.
const SB = "https://ijbezuisiudyxktqoaaf.supabase.co";
const KEY = "sb_publishable_ltjnX5pcK6aGVVE4-1j3bA_trHSfXrZ";
const PAINEL = "https://painel.niteroiense.org.br";
const SITE = (process.env.SITE_URL || "https://niteroiense.org.br").replace(/\/$/, "");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TIPO = { trilha: "Trilha", escalada: "Escalada", cicloturismo: "Pedal", curso: "Curso", oficina: "Oficina", evento: "Evento", social: "Social" };
const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

let modelo = null;   // cache entre acessos da mesma instância

function esc(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function dia(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  return `${DIAS[d.getUTCDay()]}, ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`;
}
function quando(e) {
  let s = dia(e.data_inicio);
  if (e.data_fim && e.data_fim !== e.data_inicio) s += ` a ${dia(e.data_fim)}`;
  if (e.horario_inicio) s += `, ${e.horario_inicio.slice(0, 5).replace(":", "h")}`;
  if (e.horario_fim) s += ` às ${e.horario_fim.slice(0, 5).replace(":", "h")}`;
  return s;
}
async function sb(caminho) {
  const r = await fetch(`${SB}/rest/v1/${caminho}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
  return r.ok ? r.json() : null;
}
async function lerModelo(host) {
  if (modelo) return modelo;
  const base = host ? `https://${host}` : SITE;
  const r = await fetch(`${base}/_modelos/atividade`, { redirect: "follow" });
  if (!r.ok) throw new Error(`modelo: HTTP ${r.status}`);
  modelo = await r.text();
  return modelo;
}
function preencher(html, v) {
  return html.replace(/%%(ID|TITULO|DESC|EYEBROW|CORPO)%%/g, (_, k) => v[k] ?? "");
}

module.exports = async (req, res) => {
  const id = String((req.query && req.query.id) || "").replace(/\/$/, "");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  let html;
  try {
    html = await lerModelo(req.headers && req.headers.host);
  } catch (e) {
    res.statusCode = 500;
    return res.end(`<p>Não foi possível abrir a atividade agora. <a href="${SITE}/#atividades">Ver a agenda</a></p>`);
  }

  const lista = UUID.test(id)
    ? await sb(`eventos?select=id,titulo,tipo,descricao,data_inicio,data_fim,horario_inicio,horario_fim,local,vagas_total,vagas_disponiveis,apenas_socios,dificuldade_trilha,dificuldade_escalada,dificuldade_geral,guias_ids,data_limite_inscricao,imagem_url&id=eq.${id}`)
    : null;
  const e = lista && lista[0];

  if (!e) {
    res.statusCode = 404;
    res.setHeader("Cache-Control", "public, s-maxage=60");
    return res.end(preencher(html, {
      ID: esc(id), TITULO: "Atividade não encontrada", EYEBROW: "Agenda do CNM",
      DESC: "Esta atividade já aconteceu, foi encerrada ou o link está incompleto.",
      CORPO: `<p>Esta atividade já aconteceu, foi encerrada ou o link está incompleto.</p>
        <p><a class="btn btn-green" href="${SITE}/#atividades">Ver as próximas atividades</a></p>`,
    }));
  }

  const guias = Array.isArray(e.guias_ids) && e.guias_ids.length
    ? (await sb(`associados?select=id,nome&id=in.(${e.guias_ids.join(",")})`)) || []
    : [];
  const nomesGuias = e.guias_ids && e.guias_ids.map(g => (guias.find(x => x.id === g) || {}).nome).filter(Boolean);
  const tipo = TIPO[e.tipo] || e.tipo || "Atividade";
  const nivel = e.dificuldade_trilha || e.dificuldade_escalada || e.dificuldade_geral;
  const total = e.vagas_total || 0, disp = e.vagas_disponiveis || 0;
  const encerrada = e.data_limite_inscricao && new Date(e.data_limite_inscricao) < new Date();
  const url = `${SITE}/atividade/${e.id}/`;
  const desc = [quando(e), e.local].filter(Boolean).join(" · ");

  const linhas = [
    ["Quando", quando(e)],
    e.local && ["Onde", e.local],
    nomesGuias && nomesGuias.length && [nomesGuias.length > 1 ? "Guias" : "Guia", nomesGuias.join(", ")],
    nivel && ["Nível", nivel],
    total > 0 && ["Vagas", disp > 0 ? `${disp} de ${total} disponíveis` : "Lotada — dá para entrar na fila de espera"],
    e.apenas_socios && ["Quem pode participar", "Exclusiva para sócios do CNM"],
  ].filter(Boolean);
  const texto = String(e.descricao || "").trim().split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
  // arte da atividade (migração 41 do painel): só aceita o Storage do clube
  const imagem = /^https:\/\/ijbezuisiudyxktqoaaf\.supabase\.co\/storage\/v1\/object\/public\//.test(e.imagem_url || "")
    ? e.imagem_url : null;
  const zap = `https://wa.me/?text=${encodeURIComponent(`${e.titulo} — ${desc}\n${url}`)}`;

  const corpo = `
        ${imagem ? `<figure class="capa-atividade"><img src="${esc(imagem)}" alt="${esc(e.titulo)}"></figure>` : ""}
        <dl class="ficha-atividade">${linhas.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
        ${texto}
        <p class="acoes-atividade">
          ${encerrada ? `<span class="btn btn-ghost" aria-disabled="true">Inscrições encerradas</span>`
                      : `<a class="btn btn-green" href="${PAINEL}/eventos?atividade=${esc(e.id)}">Quero participar</a>`}
          <a class="btn btn-ghost" href="${zap}" target="_blank" rel="noopener">Compartilhar no WhatsApp</a>
        </p>
        <p><small>A inscrição é feita no painel do CNM, com o seu e-mail e senha.
        ${e.apenas_socios
          ? `Ainda não é sócio? <a href="/como-participar/">Veja como participar</a>.`
          : `Esta atividade é aberta também a quem ainda não é sócio: <a href="${PAINEL}/cadastro">crie seu acesso gratuito</a>
             e depois clique em "Quero participar". <a href="/como-participar/">Saiba como se associar</a>.`}</small></p>
        <style>
          .capa-atividade{margin:0 0 1.5rem}
          .capa-atividade img{display:block;width:100%;max-width:640px;height:auto;border-radius:14px;box-shadow:0 6px 24px rgba(0,0,0,.12)}
          .ficha-atividade{display:grid;grid-template-columns:max-content 1fr;gap:.4rem 1.2rem;margin:0 0 1.5rem}
          .ficha-atividade dt{font-weight:700;color:var(--ink-soft,#5f6f82)}
          .ficha-atividade dd{margin:0}
          .acoes-atividade{display:flex;flex-wrap:wrap;gap:.6rem;margin:1.5rem 0 .5rem}
          @media (max-width:520px){.ficha-atividade{grid-template-columns:1fr;gap:.1rem}.ficha-atividade dd{margin-bottom:.6rem}}
        </style>`;

  res.statusCode = 200;
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  // prévia do WhatsApp com a arte da atividade no lugar da foto geral do site
  if (imagem) {
    html = html.replace(/<meta property="og:image" content="[^"]*">/,
      `<meta property="og:image" content="${esc(imagem)}">
<meta property="og:image:alt" content="${esc(e.titulo)}">`);
  }
  return res.end(preencher(html, {
    ID: esc(e.id), TITULO: esc(e.titulo), DESC: esc(desc),
    EYEBROW: esc(`${tipo} · ${dia(e.data_inicio)}`), CORPO: corpo,
  }));
};
