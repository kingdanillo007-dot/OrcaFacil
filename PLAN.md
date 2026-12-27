# PLAN - OrçaFácil

## 1. Visão Geral
O OrçaFácil é um micro-SaaS projetado para pequenos prestadores de serviços. O objetivo é permitir que profissionais autônomos tenham uma presença digital profissional onde clientes podem solicitar orçamentos que são enviados diretamente para o WhatsApp do prestador.

## 2. Arquitetura Técnica
A arquitetura foi escolhida para ser enxuta, de custo zero de manutenção e altamente performática.

- **Frontend:** HTML5 semântico, CSS3 com Tailwind CSS (via CDN para agilidade no MVP).
- **Lógica:** JavaScript Moderno (ES6+) Vanilla - sem frameworks pesados.
- **Estilização:** Tailwind CSS (CDN) + Lucide Icons (Ícones).
- **Armazenamento:** LocalStorage (para histórico de orçamentos no dispositivo do prestador).
- **Comunicação:** Integração direta com API do WhatsApp (`wa.me`).
- **Hospedagem Recomendada:** GitHub Pages, Vercel ou Netlify (Plano Gratuito).

## 3. Estrutura de Pastas
```text
orcafacil/
├── index.html          # Landing Page e Formulário
├── dashboard.html      # Painel de histórico de orçamentos
├── assets/
│   ├── css/
│   │   └── styles.css  # Customizações pontuais
│   ├── js/
│   │   ├── main.js     # Lógica do formulário e WhatsApp
│   │   ├── storage.js  # Gerenciamento de LocalStorage
│   │   └── utils.js    # Formatadores e helpers
│   └── img/            # Logos e ícones
├── PLAN.md
└── TASKS.md
```

> **Nota de implementação (v1):** a estrutura acima é a referência conceitual. A implementação entregue usa `index.html` (landing + formulário + view `#painel` do prestador), `css/style.css` (componentes e identidade visual sobre o Tailwind CDN) e `js/app.js` (formulário, WhatsApp, LocalStorage, filtros e backup), além de `AGENTS.md` na raiz. O painel deixou de ser um arquivo separado (`dashboard.html`) e passou a ser uma view acessada por `#painel`. Regras de colaboração entre agentes: `AGENTS.md`.
>
> **White-label (revisão pós-auditoria):** o destino das solicitações e o nome da empresa exibido no site são configuráveis sem editar código. Padrão em `CONFIG` (`js/app.js`); a configuração efetiva é resolvida por campo com precedência `querystring` (`?w=NUMERO&empresa=NOME`, aliases `whatsapp`/`nome`, validados e sanitizados) > LocalStorage (`orcafacil.config.v1`, editável no card do painel `#painel`) > `CONFIG`. Valores inválidos são ignorados. O número padrão é um placeholder de exemplo: aparece com aviso no painel e oculta o link direto do site até ser configurado. O cliente final não passa por modal de configuração; o pedido é enviado diretamente ao WhatsApp do prestador. O painel é um histórico local do dispositivo (não recebe pedidos de outros aparelhos).

## 4. Fluxo de Dados
1. O Cliente preenche o formulário na `index.html`.
2. O JS valida os dados (incluindo o telefone com DDD válido e bloqueio de sequências repetidas) e formata uma mensagem amigável, com a marca da empresa efetiva.
3. O sistema salva os dados no LocalStorage (histórico local do dispositivo, útil para o prestador).
4. O navegador abre o link do WhatsApp (número do prestador definido por URL, painel ou padrão) com a mensagem pré-preenchida; o modal de sucesso oferece "Abrir WhatsApp" e "Copiar mensagem".
