// ============================================================
// Função serverless (Vercel) — serve a rota "/" do catálogo Impala
// ============================================================
// Motivo de existir: o WhatsApp (e a maioria dos apps de mensagem) não
// executa o JavaScript da página pra montar a prévia do link (o card com
// imagem+título+descrição) — ele só lê o HTML bruto que o servidor manda.
// Como o catálogo é uma SPA sem backend, essa função serve o HTML real
// (catalogo-base.html) trocando o marcador __OG_TITLE__ pelo nome do
// vendedor identificado no link, ANTES de responder.
//
// IMPORTANTE: pra essa rota realmente ser chamada, não pode existir nenhum
// arquivo chamado "index.html" na raiz do repositório — o Vercel serve
// esse nome direto pra rota "/" por cima de qualquer rewrite do
// vercel.json. Por isso o HTML real da página se chama
// "catalogo-base.html", e o index.html antigo precisa ser APAGADO (não só
// substituído) do repositório.
//
// Sem nenhuma biblioteca/instalação: o repositório não tem processo de
// build nem package.json, então a consulta ao Supabase aqui é feita direto
// por fetch na API REST (mesma URL/chave pública que o app já usa).
//
// Link de UM produto (18/12/2026, igual ao Ofertas da Semana):
// ?v=<slug>&item=<código>. Aí a prévia mostra a foto do produto, o nome
// dele no título e o preço unitário da área do vendedor na descrição. Com
// "&zero" (link sem preço) o preço não aparece. Procura o código nas duas
// marcas (Impala e Risqué). Se o produto não for achado (saiu do catálogo,
// está oculto...), cai na prévia normal — nunca trava a página.

const SUPABASE_URL = "https://eubbzefshftafjjcirna.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_GZ-duizLJSQSVcdYejzWGQ_wdNUu8vA";

const OG_DESC_PADRAO = "Facilite suas compras com o Catálogo Esmaltes!";
const OG_IMAGEM_PADRAO = "https://catalogo-impala.vercel.app/assets/esmaltes-0127-link.jpg";

// Mesmas marcas do config.js: tabela e bucket de fotos de cada uma.
const MARCAS = [
  { tabela: "impala", bucketImagens: "produtos-impala" },
  { tabela: "risque", bucketImagens: null },
];

async function consultarSupabase(caminho) {
  const resposta = await fetch(`${SUPABASE_URL}/rest/v1/${caminho}`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
  });
  if (!resposta.ok) throw new Error(`Supabase respondeu ${resposta.status}`);
  return resposta.json();
}

// Mesma lógica de identificação de vendedor que o app já usa no navegador
// (ver resolverVendedorId em supabase-client.js): prioridade pro parâmetro
// ?v=slug; se não tiver, consulta a tabela "dominios_antigos" pelo domínio
// usado (vendedor que já tinha catálogo próprio antes da migração).
async function resolverSlug(req) {
  const url = new URL(req.url, `https://${req.headers.host}`);
  const vParam = url.searchParams.get("v");
  if (vParam) return vParam.trim();

  const dominio = req.headers.host;
  try {
    const linhas = await consultarSupabase(`dominios_antigos?dominio=eq.${encodeURIComponent(dominio)}&select=slug`);
    return linhas[0]?.slug || null;
  } catch (erro) {
    console.error("[Impala/api/catalogo] Erro ao resolver vendedor pelo domínio:", erro);
    return null;
  }
}

async function buscarVendedor(slug) {
  if (!slug) return null;
  try {
    const linhas = await consultarSupabase(`vendedores?slug=eq.${encodeURIComponent(slug)}&select=nome,area`);
    return linhas[0] || null;
  } catch (erro) {
    console.error("[Impala/api/catalogo] Erro ao buscar o vendedor:", erro);
    return null;
  }
}

// Mesmo critério do catálogo: só produto ativo (não oculto) da área do
// vendedor. Foto: a da tabela (imagem_url) ou, se não tiver, a do bucket da
// marca pelo código — igual ao montarUrlImagem do supabase-client.js.
async function buscarProduto(area, codigo) {
  if (!/^\d+$/.test(codigo)) return null; // código Martins é sempre número
  const resultados = await Promise.all(
    MARCAS.map(async ({ tabela, bucketImagens }) => {
      const linhas = await consultarSupabase(
        `${tabela}?area=eq.${encodeURIComponent(area)}&codigo=eq.${codigo}&ativo=eq.true` +
          `&select=descricao,preco_unitario,imagem_url&limit=1`
      );
      if (!linhas[0]) return null;
      const p = linhas[0];
      const foto = p.imagem_url || (bucketImagens ? `${SUPABASE_URL}/storage/v1/object/public/${bucketImagens}/${codigo}.jpg` : null);
      return { descricao: p.descricao, preco: p.preco_unitario, foto_url: foto };
    })
  );
  return resultados.find(Boolean) || null;
}

// 2343.4 -> "R$ 2.343,40" (sem depender do idioma do servidor)
function formatarPreco(valor) {
  const [inteiro, centavos] = Number(valor).toFixed(2).split(".");
  return `R$ ${inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${centavos}`;
}

function escaparHtml(texto) {
  return String(texto)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function montarHtml(titulo, descricao, imagem) {
  const fs = require("fs");
  const path = require("path");
  const htmlBruto = fs.readFileSync(path.join(process.cwd(), "catalogo-base.html"), "utf-8");
  return htmlBruto
    .replaceAll("__OG_TITLE__", escaparHtml(titulo))
    .replaceAll("__OG_DESC__", escaparHtml(descricao))
    .replaceAll("__OG_IMAGE__", escaparHtml(imagem));
}

module.exports = async (req, res) => {
  try {
    const slug = await resolverSlug(req);
    const vendedor = await buscarVendedor(slug);

    let titulo = vendedor?.nome ? `Catálogo Esmaltes - ${vendedor.nome}` : "Catálogo Esmaltes";
    let descricao = OG_DESC_PADRAO;
    let imagem = OG_IMAGEM_PADRAO;

    const url = new URL(req.url, `https://${req.headers.host}`);
    const codigoItem = (url.searchParams.get("item") || "").trim();
    const semPreco = url.searchParams.has("zero");

    if (vendedor && codigoItem) {
      try {
        const produto = await buscarProduto(vendedor.area || "SC", codigoItem);
        if (produto) {
          const nomeCatalogo = titulo;
          titulo = produto.descricao;
          descricao = semPreco
            ? `Veja no catálogo: ${nomeCatalogo}`
            : `Por apenas: ${formatarPreco(produto.preco)} 💥 · ${nomeCatalogo}`;
          if (produto.foto_url) imagem = produto.foto_url;
        }
      } catch (erro) {
        console.error("[Impala/api/catalogo] Não consegui montar a prévia do produto:", erro);
      }
    }

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.status(200).send(montarHtml(titulo, descricao, imagem));
  } catch (erro) {
    console.error("[Impala/api/catalogo] Erro ao montar a página:", erro);
    // Em caso de erro, não deixa o catálogo fora do ar — serve o HTML base
    // sem o título personalizado.
    try {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.status(200).send(montarHtml("Catálogo Esmaltes", OG_DESC_PADRAO, OG_IMAGEM_PADRAO));
    } catch (erroFinal) {
      res.status(500).send("Erro ao carregar o catálogo.");
    }
  }
};
