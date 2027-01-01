# TASKS - OrçaFácil MVP

> **Status geral:** v1 completa, funcional e com correções da auditoria aplicadas (white-label por URL, validação de telefone e proteção contra surrogates Unicode).
> **Implementação:** `index.html`, `css/style.css`, `js/app.js` (o painel é uma view `#painel` dentro de `index.html`). Regras de colaboração em `AGENTS.md`.
> **Última atualização:** 2026-12-31 — Claude.

## Fase 1: Setup e Estrutura Base
- [x] Criar estrutura de pastas conforme PLAN.md.
  - Feito: `index.html`, `css/style.css`, `js/app.js` e `AGENTS.md` na raiz (estrutura definida pela pessoa usuária; `dashboard.html` virou a view `#painel`).
- [x] Configurar `index.html` base com Tailwind CSS via CDN (versão fixada `3.4.17`) + Lucide Icons (`1.96.0`).
- [x] Definir identidade visual minimalista e profissional (verde-esmeralda, azul-marinho, Plus Jakarta Sans, componentes próprios em `css/style.css`).

## Fase 2: Landing Page & Formulário
- [x] Criar Hero Section (chamada para ação, prévia visual da solicitação, faixa de vantagens).
- [x] Criar seção de serviços (8 categorias clicáveis que pré-selecionam a categoria no formulário).
- [x] Criar seção "Como funciona" (3 passos).
- [x] Desenvolver Formulário de Orçamento:
  - [x] Nome, WhatsApp, Bairro/Cidade.
  - [x] Categoria do serviço.
  - [x] Descrição do Serviço (contador de caracteres, mínimo de 10).
  - [x] Prazo / Urgência (Substitui a "Data preferencial para visita" do plano original — decisão de escopo da v1).
  - [ ] Upload de fotos (via Input File - apenas preview) — **fora do escopo da v1**; as fotos não são enviadas pelo `wa.me`, então o campo foi adiado.
- [x] Implementar validação de campos obrigatórios (mensagens inline, `aria-invalid`, foco no primeiro erro, limpeza do erro ao corrigir).

## Fase 3: Integração WhatsApp
- [x] Criar script para capturar dados do formulário (`js/app.js`).
- [x] Implementar função de formatação de mensagem (Markdown do WhatsApp: `*negrito*`, `_itálico_`, quebras de linha).
- [x] Criar gerador de link `https://wa.me/...` com a mensagem encodada (DDI 55 adicionado automaticamente).
- [x] Campo fácil para configurar o WhatsApp do prestador no painel (cartão de configuração com WhatsApp + nome da empresa, salvo no LocalStorage; sem modal no envio do cliente — ver revisão pós-auditoria).
- [x] Modal de sucesso com prévia da mensagem, botão "Abrir WhatsApp" e "Copiar mensagem".

## Fase 4: Histórico & LocalStorage
- [x] Implementar lógica para salvar cada solicitação no LocalStorage (`orcafacil.solicitacoes.v1` e `orcafacil.config.v1`).
- [x] Criar painel de histórico do prestador (view `#painel` em `index.html`; `dashboard.html` não foi criado para manter a estrutura de 3 arquivos pedida).
- [x] Adicionar funcionalidade de "Excluir" (com modal de confirmação) e de alteração de status: Pendente → Orçado → Fechado (substitui "Marcar como Atendido").
- [x] Filtros de status (Todas, Pendentes, Orçados, Fechados) com contadores.
- [x] Busca por nome, WhatsApp, bairro, serviço ou descrição (ignora acentos e maiúsculas).
- [x] Estatísticas no topo do painel (total, pendentes, orçados, fechados).
- [x] Exportar backup em CSV (UTF-8 com BOM, separador `;`, proteção contra fórmulas) e em JSON.
- [x] Importar backup JSON (mescla sem duplicar pelo `id`; valida e sanitiza os dados).
- [x] Ações por solicitação: "Chamar no WhatsApp" (mensagem pronta para o cliente), "Copiar detalhes" e "Excluir".

## Fase 5: Refinamentos e Responsividade
- [x] Garantir que o formulário seja perfeito em dispositivos móveis (mobile-first, menu hambúrguer, modal em formato bottom sheet, sem overflow horizontal em 390px).
- [x] Adicionar máscara de entrada de telefone/WhatsApp (Brasil, com ou sem DDI 55). Máscara de data não se aplica na v1 (não há campo de data).
- [x] Testar fluxo completo do formulário ao WhatsApp (popup `wa.me` verificado com a mensagem codificada), persistência, filtros, status, exclusão, exportação/importação e navegação site ↔ painel em Chromium headless (desktop e mobile).

## Extras entregues na v1
- [x] `AGENTS.md` com as regras de colaboração entre agentes.
- [x] Roteamento por hash (`#painel` mostra o painel; demais âncoras mostram o site e rolam até a seção).
- [x] Toasts de feedback, modais acessíveis (Escape, foco preso, retorno de foco) e animações de revelação com respeito a `prefers-reduced-motion`.
- [x] Sincronização do histórico entre abas abertas no mesmo navegador (evento `storage`).
- [x] Estado vazio do painel com atalho para o formulário e proteção contra dados inválidos no LocalStorage.

## Revisão pós-auditoria (2026-12-27 — OpenCode)
- [x] White-label sem editar código: `CONFIG` padrão em `js/app.js` (`whatsappPrestador: '5511999999999'`, `nomeEmpresa: 'OrçaFácil Serviços'`) e leitura de `?w=NUMERO&empresa=NOME` (aliases `whatsapp`/`nome`). Precedência por campo: URL > LocalStorage > `CONFIG`.
- [x] Removido o modal obrigatório de configuração do fluxo do cliente final; o pedido é montado e enviado direto ao WhatsApp do prestador (padrão, link ou painel).
- [x] Painel do prestador (`#painel`) com card de configuração completo (WhatsApp + nome da empresa), badges "Via link" / "Configurado" / "Número de exemplo", erro inline e persistência em `orcafacil.config.v1`; ao salvar, parâmetros `w`/`empresa` são limpos da URL via `history.replaceState`.
- [x] Textos revisados: cliente envia direto ao WhatsApp do profissional; painel local = histórico neste dispositivo / cadastro manual do prestador; número padrão marcado como exemplo e sem link direto exposto.
- [x] Validação de telefone: DDD 11–99, 8 ou 9 dígitos, bloqueio de sequências repetidas e assinante iniciado em 0; normalização de DDI 55 (preservando DDD 55 local); `maxlength` de `#whatsapp` e `#config-whatsapp` = 20.
- [x] Proteção contra surrogates Unicode: `limparTexto()` com `/\p{Surrogate}/gu` aplicada em `sanitizeRequest`, `str`, `escapeHtml`, `buildWaLink` (antes de `encodeURIComponent`) e `csvCell`; limites por code points (`Array.from`) preservam emojis válidos.
- [x] Nome da empresa sanitizado (remove controles/formatadores e marcação Markdown, limita a 60 code points) e aplicado via `textContent`; título, header, footer e mensagens usam a marca efetiva.
- [x] Backup JSON exporta a configuração efetiva e a importação preenche configuração ausente/inválida sem sobrescrever a existente.
- [x] Testado em Chromium headless (Playwright/desktop 1366px e mobile 390px): 287 checagens sem falhas, sem overflow horizontal e sem erros no console (URL/white-label, precedência, URL inválida/XSS, validação e máscara de telefone, surrogates em campos e LocalStorage, painel, filtros, status, exclusão, CSV/JSON, importação, sincronização entre abas).
- [x] Finalizada a implementação do "Gerador de Link White-Label e QR Code" na aba do prestador (copiar link, testar link e baixar QR Code em PNG).
- [ ] Observação: o número padrão `5511999999999` é placeholder de exemplo e é usado como fallback sem passar pela validação estrita; em produção, personalize via URL ou painel.

## Ajustes de produção (2026-12-31 — Claude)
- [x] Envio do formulário bloqueado, com aviso, enquanto o WhatsApp for o número de exemplo (nada é salvo no histórico nem aberto no `wa.me`).
- [x] Salvar a configuração do prestador recarrega o Gerador de Link & QR Code e descarta o link e o QR Code antigos.
- [x] Meta tags Open Graph no `index.html` (texto estático: a prévia mostra o nome padrão, mesmo em links com `?empresa=`).
- [ ] Testar os três ajustes no navegador (não testados após a edição).

## Próximos passos sugeridos (não incluídos na v1)
- [ ] Upload de fotos com preview (e, se houver backend, envio junto com a solicitação).
- [ ] Data preferencial para visita (além do Prazo/Urgência).
- [ ] Upload de logo do prestador e mensagem padrão personalizável (nome da empresa e WhatsApp já são personalizáveis por URL ou painel).
- [ ] Testes automatizados versionados no repositório.
- [ ] PWA (instalável/offline) e publicação em GitHub Pages, Vercel ou Netlify.
