// ============================================================
// CONEXÃO COM O SUPABASE — versão do site COMPARTILHADO
// ============================================================
// Busca os produtos reais no Supabase. Se as credenciais em config.js
// ainda não foram preenchidas (ou der algum erro de conexão), o app
// usa os produtos de exemplo (MOCK_PRODUCTS) automaticamente — assim
// o catálogo nunca fica em branco.

// Monta o link público da foto a partir do código do produto.
// Padrão confirmado no bucket do Leonardo:
// {url}/storage/v1/object/public/{bucket}/{codigo}.jpg
// "bucketImagens" agora é por marca (ver CONFIG.supabase.marcas) — a Risqué
// não tem bucket próprio porque toda imagem dela já vem preenchida direto
// na tabela (imagem_url), então essa função nem chega a ser chamada pra ela.
function montarUrlImagem(codigo, bucketImagens) {
  const { url } = CONFIG.supabase;
  return `${url}/storage/v1/object/public/${bucketImagens}/${codigo}.jpg`;
}

// ---------- Descobrir QUEM é o vendedor a partir do link usado ----------
// Prioridade 1: parâmetro ?v=slug na URL — usado por vendedores cadastrados
// DEPOIS da migração pro site único (mesmo padrão do "Ofertas da Semana").
// Prioridade 2: domínio antigo (ex: catalogo-impala-wesley.vercel.app),
// consultado na tabela "dominios_antigos" — usado pelos vendedores que já
// tinham catálogo próprio individual antes da migração, pra não precisar
// trocar o link que já está com os clientes deles.
// Retorna o slug (string) ou null se não conseguir identificar ninguém.
async function resolverVendedorId() {
  const params = new URLSearchParams(window.location.search);
  const vParam = params.get("v");
  if (vParam) return vParam.trim();

  const { url, anonKey } = CONFIG.supabase;
  if (!url || !anonKey) return null;

  try {
    const client = window.supabase.createClient(url, anonKey);
    const dominio = window.location.hostname;
    const { data, error } = await client
      .from("dominios_antigos")
      .select("slug")
      .eq("dominio", dominio)
      .maybeSingle();

    if (error || !data) return null;
    return data.slug;
  } catch (erro) {
    console.error("[Impala] Erro ao resolver vendedor pelo domínio:", erro);
    return null;
  }
}

// Grava uma linha na tabela "ofertas_visualizacoes" toda vez que um catálogo
// é aberto — é o que alimenta a tela "Acessos" do Painel de Vendedores. Roda
// em segundo plano (não espera resposta, não trava o carregamento do
// catálogo) e qualquer erro fica só no console, nunca interrompe o app pro
// cliente.
function registrarAcesso(vendedorId) {
  if (!vendedorId) return;

  // O registro agora passa por uma função no servidor (api/registrar-acesso),
  // que lê o IP real de quem acessou - o navegador não insere mais direto
  // no Supabase. O IP ajuda, mais pra frente, a tentar diferenciar o
  // próprio vendedor dos clientes dele nos acessos.
  try {
    fetch(`/api/registrar-acesso?v=${encodeURIComponent(vendedorId)}`).catch((erro) => {
      console.error("[Impala] Erro ao registrar acesso:", erro);
    });
  } catch (erro) {
    console.error("[Impala] Erro ao registrar acesso:", erro);
  }
}

// Busca na tabela "vendedores" os dados desse vendedor: se está ativo
// (assinatura em dia), qual é a ÁREA de preço dele (SC, PR, etc.), e os
// dados que aparecem no cabeçalho (nome, foto, whatsapp).
// "encontrado: false" quer dizer que o slug não existe na tabela - nesse
// caso mostramos a tela de "catálogo não encontrado", NÃO o catálogo
// normal (diferente do padrão antigo, porque aqui não temos mais nenhum
// dado fixo de vendedor pra usar como retaguarda).
async function buscarStatusVendedor(vendedorId) {
  const { url, anonKey } = CONFIG.supabase;
  const semDados = { encontrado: false, ativo: true, area: "SC", foto_url: null, nome: "", whatsapp: "" };

  if (!url || !anonKey || !vendedorId) return semDados;

  try {
    const client = window.supabase.createClient(url, anonKey);
    const { data, error } = await client
      .from("vendedores")
      .select("ativo, area, foto_url, nome, whatsapp")
      .eq("slug", vendedorId)
      .maybeSingle();

    if (error) {
      // Erro de rede/conexão: não temos como saber quem é o vendedor,
      // então mostramos a tela de "não encontrado" (não dá pra abrir o
      // catálogo sem nome/whatsapp de ninguém pra usar).
      console.error("[Impala] Erro ao checar status do vendedor:", error);
      return semDados;
    }
    if (!data) return semDados; // slug realmente não existe na tabela

    return {
      encontrado: true,
      ativo: data.ativo !== false,
      area: data.area || "SC",
      foto_url: data.foto_url || null,
      nome: data.nome || "",
      whatsapp: data.whatsapp || "",
    };
  } catch (erro) {
    console.error("[Impala] Erro ao checar status do vendedor:", erro);
    return semDados;
  }
}

// "area" é a área de preço do vendedor logado (vem de buscarStatusVendedor).
// Busca EM PARALELO na tabela de cada marca (CONFIG.supabase.marcas) e junta
// tudo numa lista só, marcando cada produto com o nome da marca (campo
// "marca") — é esse campo que alimenta a aba de cima (Impala/Risqué).
async function buscarProdutos(area) {
  const { url, anonKey, marcas } = CONFIG.supabase;

  const semSupabaseConfigurado = !url || !anonKey;
  if (semSupabaseConfigurado) {
    console.info("[Esmaltes] Supabase não configurado ainda — usando produtos de exemplo.");
    return MOCK_PRODUCTS;
  }

  const client = window.supabase.createClient(url, anonKey);

  const resultadosPorMarca = await Promise.all(
    marcas.map(async ({ nome, tabela, bucketImagens }) => {
      try {
        const { data, error } = await client
          .from(tabela)
          .select("*")
          .eq("ativo", true)
          .eq("area", area || "SC")
          .order("colecao", { ascending: true })
          .order("descricao", { ascending: true });

        if (error) throw error;
        if (!data) return [];

        // Liga cada produto à sua foto no bucket pelo código (1 código = 1
        // imagem), a menos que a linha já tenha um imagem_url específico
        // preenchido na tabela (caso da Risqué, onde toda imagem já vem assim).
        return data.map((produto) => ({
          ...produto,
          marca: nome,
          imagem_url: produto.imagem_url || (bucketImagens ? montarUrlImagem(produto.codigo, bucketImagens) : ""),
        }));
      } catch (erro) {
        console.error(`[Esmaltes] Erro ao buscar produtos da marca ${nome} no Supabase:`, erro);
        return [];
      }
    })
  );

  const produtos = resultadosPorMarca.flat();
  if (produtos.length === 0) {
    console.warn("[Esmaltes] Supabase conectou mas não retornou produtos — usando exemplo.");
    return MOCK_PRODUCTS;
  }
  return produtos;
}
