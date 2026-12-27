# AGENTS.md — Regras de Colaboração (OrçaFácil)

Este projeto pode ser editado por diferentes agentes de IA: **OpenCode, Claude Desktop, Gemini, ChatGPT e Ollama** (e por pessoas). As regras abaixo valem para todos, sem exceção.

## 1. Antes de agir
- **Sempre leia `PLAN.md` e `TASKS.md` (na raiz) antes de qualquer alteração.** O `PLAN.md` é a fonte de verdade sobre visão, arquitetura e fluxo de dados; o `TASKS.md` mostra o que já foi feito e o que está pendente.
- Identifique a tarefa que pretende assumir e verifique se outro agente já não a concluiu. Evite retrabalho e não desfaça trabalho de outros agentes sem justificativa registrada.

## 2. Caminhos
- **Use sempre caminhos relativos à raiz do projeto** (ex.: `css/style.css`, `js/app.js`, `index.html`). Nunca grave caminhos absolutos de máquina, usuário ou sistema operacional em arquivos, documentação, commits ou exemplos de código.
- A estrutura vigente da implementação é: `index.html`, `css/style.css` e `js/app.js` (conforme definido pela pessoa responsável). A árvore de pastas do `PLAN.md` é referência conceitual.

## 3. Credenciais e dados sensíveis
- **Nunca exponha credenciais**: não escreva senhas, tokens, chaves de API, números privados de clientes ou dados pessoais reais em código, documentação, logs, prints ou respostas.
- Se alguma configuração sensível for necessária, use variáveis de ambiente ou placeholders (ex.: `SEU_TOKEN_AQUI`) e mantenha segredos fora do repositório.
- O OrçaFácil é local-first: os dados ficam no `LocalStorage` do navegador. Não adicione backend, rastreamento ou serviços de terceiros que enviem dados pessoais sem autorização explícita.

## 4. Depois de concluir
- **Atualize o `TASKS.md`**: marque como `[x]` as tarefas concluídas, registre ajustes/desvios e anote o que ficou pendente ou sugerido. Use o formato já existente e acrescente uma linha curta com data e agente quando for útil.
- Se a sua alteração mudar o plano (novo requisito, decisão de arquitetura), atualize também o `PLAN.md` de forma objetiva.

## 5. Boas práticas de edição
- Faça mudanças pequenas, focadas e incrementais; preserve o estilo e a organização do código existente.
- Mantenha o projeto funcionando: HTML semântico e acessível, CSS mobile-first, JavaScript vanilla (ES6+) sem dependências desnecessárias.
- Antes de finalizar, teste o fluxo principal (formulário → mensagem → link `wa.me` → histórico/filtros → exportação) e não deixe erros no console.
- Nunca inclua dados de teste reais no lugar de configurações; deixe claros os placeholders.
- Em caso de dúvida ou conflito entre agentes, prevalecem: (1) instrução da pessoa usuária, (2) `PLAN.md`, (3) `TASKS.md`, (4) este arquivo.
