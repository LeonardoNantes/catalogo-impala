// ============================================================
// CONFIGURAÇÃO DO CATÁLOGO — site COMPARTILHADO do Impala
// ============================================================
// Esta versão é diferente da versão "1 vendedor = 1 pasta" de antes:
// aqui NÃO existe mais vendedorId nem nome/whatsapp fixos. Cada acesso
// descobre sozinho quem é o vendedor (por ?v=slug na URL, ou pelo
// domínio antigo) e busca nome/foto/whatsapp dele no Supabase, na hora.
// Ver resolver-vendedor.js e supabase-client.js.

const CONFIG = {
  // ---- Marca / catálogo ----
  // O catálogo deixou de ser só da Impala: agora reúne mais de uma marca de
  // esmalte (Impala + Risqué, e no futuro Colorama) numa aba só — por isso o
  // nome visível virou "Catálogo Esmaltes" (decisão do Leonardo, 29/11/2026).
  // Os LINKS/domínio continuam "impala" de propósito (ele pediu pra não mexer
  // neles) — só o nome que aparece pro cliente mudou.
  nomeCatalogo: "Catálogo Esmaltes",
  sloganMarca: "💅 Esmaltes, a cor da sua moda! 💅",

  // ---- Vendedor: valores usados só nos primeiros instantes, antes de
  // carregar os dados reais do vendedor identificado pelo link ----
  vendedorPadrao: {
    slogan: "O seu Vendedor!",
    foto: "assets/vendedor-foto.jpg",
  },

  // ---- Cores da marca (usadas no cabeçalho e nos botões) ----
  corPrimaria: "#1a1a2e", // fundo do cabeçalho
  corDestaque: "#e91e63", // botão de enviar pedido, destaques
  corDourada: "#d4af37", // borda discreta da foto do vendedor + aba de marca ativa

  // Paleta dos cards de coleção — tons de rosa/magenta/dourado, alternados
  // entre os cards pra dar variedade sem fugir da marca.
  paletaCards: ["#c2185b", "#e91e63", "#ad1457", "#f06292", "#9c27b0"],

  // ---- Supabase ----
  // Uma tabela de produtos por marca de esmalte — o catálogo busca nas duas
  // (em paralelo) e junta tudo numa lista só, marcando cada produto com o
  // nome da marca (campo "marca", usado pra montar a aba de cima).
  supabase: {
    url: "https://eubbzefshftafjjcirna.supabase.co",
    anonKey: "sb_publishable_GZ-duizLJSQSVcdYejzWGQ_wdNUu8vA",
    marcas: [
      { nome: "Impala", tabela: "impala", bucketImagens: "produtos-impala" },
      { nome: "Risqué", tabela: "risque", bucketImagens: null },
    ],
  },
};
