/* ==========================================================================
   OrçaFácil — lógica da aplicação (JavaScript vanilla, ES6+)
   - Landing page + formulário de orçamento
   - Geração da mensagem e link wa.me
   - Painel do prestador (LocalStorage, filtros, CSV/JSON)
   ========================================================================== */
(function () {
  'use strict';

  /* ============================== Configuração ============================== */

  /**
   * Configuração padrão (fallback). Pode ser sobrescrita por:
   * 1) parâmetros da URL (?w=NUMERO&empresa=NOME) — white-label por link;
   * 2) configuração salva no painel do prestador (LocalStorage).
   * O número abaixo é apenas um exemplo: troque por um número real ou use a URL/painel.
   */
  const CONFIG = {
    whatsappPrestador: '5511999999999',
    nomeEmpresa: 'OrçaFácil Serviços'
  };

  const STORAGE_KEYS = {
    requests: 'orcafacil.solicitacoes.v1',
    settings: 'orcafacil.config.v1'
  };

  const PRAZOS = {
    urgente: { label: 'Urgente (hoje ou amanhã)', curto: 'Urgente' },
    semana: { label: 'Nesta semana', curto: 'Nesta semana' },
    quinzena: { label: 'Nas próximas 2 semanas', curto: 'Em até 2 semanas' },
    flexivel: { label: 'Sem pressa / flexível', curto: 'Flexível' }
  };

  const STATUS = {
    pendente: { label: 'Pendente' },
    orcado: { label: 'Orçado' },
    fechado: { label: 'Fechado' }
  };
  const STATUS_ORDER = ['pendente', 'orcado', 'fechado'];

  const DEFAULT_DIRECT_MESSAGE = 'Olá! Gostaria de tirar uma dúvida e pedir um orçamento.';

  /* ================================= Estado ================================= */

  const state = {
    requests: [],
    settings: { whatsappPrestador: '', nomeEmpresa: '' },
    linkConfig: { whatsappPrestador: '', nomeEmpresa: '' },
    filter: 'todas',
    search: '',
    successMessage: '',
    qrcode: null
  };

  /* ============================== Helpers DOM =============================== */

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  function refreshIcons() {
    try {
      if (window.lucide && typeof window.lucide.createIcons === 'function') {
        window.lucide.createIcons();
      }
    } catch (error) {
      /* ícones são decorativos: nunca devem interromper o fluxo */
    }
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /* ============================ Helpers gerais ============================== */

  /**
   * Remove surrogates Unicode isolados (emojis cortados ao meio).
   * Sem isso, encodeURIComponent lança URIError e quebra o envio.
   */
  function limparTexto(value) {
    return String(value == null ? '' : value).replace(/\p{Surrogate}/gu, '');
  }

  /** Limita o texto por code points (não corta pares surrogate/emojis ao meio). */
  function limitarTexto(value, max) {
    const chars = Array.from(String(value == null ? '' : value));
    return chars.length > max ? chars.slice(0, max).join('') : chars.join('');
  }

  function escapeHtml(value) {
    return limparTexto(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function str(value) {
    return limparTexto(value).trim();
  }

  /** Nome de empresa seguro para exibir no HTML, no título e nas mensagens. */
  function sanitizeCompanyName(value) {
    let text = limparTexto(value)
      .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
      .replace(/[*_~`]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    text = limitarTexto(text, 60).trim();
    return text;
  }

  function onlyDigits(value) {
    return String(value == null ? '' : value).replace(/\D+/g, '');
  }

  /**
   * Normaliza para DDD + número (10 ou 11 dígitos): remove zeros à esquerda e,
   * quando há mais de 11 dígitos, remove o DDI 55 (mantendo o DDD 55 local).
   */
  function digitsPhone(value) {
    let digits = onlyDigits(value).replace(/^0+/, '');
    if (digits.length > 11 && digits.startsWith('55')) digits = digits.slice(2).replace(/^0+/, '');
    return digits.slice(0, 11);
  }

  /** Retorna a mensagem de erro do telefone brasileiro ou '' quando é válido. */
  function phoneValidationMessage(value) {
    const digits = digitsPhone(value);
    if (digits.length !== 10 && digits.length !== 11) {
      return 'Número incompleto. Use DDD + número, ex.: (11) 99999-0000.';
    }
    const ddd = parseInt(digits.slice(0, 2), 10);
    if (ddd < 11 || ddd > 99) {
      return 'DDD inválido. Use um DDD entre 11 e 99, ex.: (11) 99999-0000.';
    }
    const subscriber = digits.slice(2);
    if (/^(\d)\1+$/.test(digits) || /^(\d)\1+$/.test(subscriber)) {
      return 'Número inválido. Evite sequências repetidas como 99999-9999.';
    }
    if (subscriber.charAt(0) === '0') {
      return 'Número inválido. O número não pode começar com 0 após o DDD.';
    }
    return '';
  }

  function isValidPhoneBR(value) {
    return phoneValidationMessage(value) === '';
  }

  /** Máscara progressiva brasileira: (11) 99999-0000 / (11) 9999-0000 */
  function formatPhone(value) {
    const digits = digitsPhone(value);
    if (!digits) return '';
    if (digits.length <= 2) return '(' + digits;
    if (digits.length <= 6) return '(' + digits.slice(0, 2) + ') ' + digits.slice(2);
    if (digits.length <= 10) return '(' + digits.slice(0, 2) + ') ' + digits.slice(2, 6) + '-' + digits.slice(6);
    return '(' + digits.slice(0, 2) + ') ' + digits.slice(2, 7) + '-' + digits.slice(7);
  }

  /** Número no formato internacional aceito pelo wa.me (55 + DDD + número). */
  function toWaNumber(value) {
    const digits = digitsPhone(value);
    if (digits.length === 10 || digits.length === 11) return '55' + digits;
    return digits;
  }

  function normalizeText(value) {
    return String(value == null ? '' : value)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function generateId() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return window.crypto.randomUUID();
      }
    } catch (error) { /* usa fallback abaixo */ }
    return 'sol-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function toIsoOrNull(value) {
    if (value == null || value === '') return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  function formatDateTime(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '—';
    try {
      return new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
      }).format(date);
    } catch (error) {
      return date.toLocaleString();
    }
  }

  function formatDate(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '—';
    try {
      return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
    } catch (error) {
      return date.toLocaleDateString();
    }
  }

  function relativeTime(iso) {
    const date = new Date(iso);
    const diff = Date.now() - date.getTime();
    if (Number.isNaN(diff)) return '—';
    if (diff < 0) return 'agora mesmo';
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return 'agora mesmo';
    if (minutes < 60) return 'há ' + minutes + ' min';
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return 'há ' + hours + ' h';
    const days = Math.floor(hours / 24);
    if (days === 1) return 'ontem';
    if (days < 7) return 'há ' + days + ' dias';
    return formatDate(iso);
  }

  function initials(name) {
    const parts = str(name).split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2);
    return parts[0].charAt(0) + parts[parts.length - 1].charAt(0);
  }

  function firstName(name) {
    const parts = str(name).split(/\s+/).filter(Boolean);
    return parts.length ? parts[0] : '';
  }

  function dateStamp() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  }

  /* ============================== Mensagens ================================= */

  /** Monta a mensagem formatada (padrão WhatsApp) enviada ao prestador. */
  function buildQuoteMessage(data) {
    const prazoLabel = (PRAZOS[data.prazo] && PRAZOS[data.prazo].label) || str(data.prazo) || 'A combinar';
    const empresa = getEffectiveConfig().nomeEmpresa;
    return [
      '*NOVA SOLICITAÇÃO DE ORÇAMENTO*',
      '',
      '*Nome:* ' + str(data.nome),
      '*WhatsApp:* ' + formatPhone(data.whatsapp),
      '*Serviço:* ' + str(data.categoria),
      '*Local:* ' + str(data.local),
      '*Prazo:* ' + prazoLabel,
      '',
      '*Descrição do serviço:*',
      str(data.descricao),
      '',
      '_Solicitação enviada via ' + empresa + '_'
    ].join('\n');
  }

  /** Mensagem curta de retorno ao cliente, usada no painel do prestador. */
  function buildClientMessage(req) {
    const nome = firstName(req.nome) || 'tudo bem';
    const prazo = (PRAZOS[req.prazo] && PRAZOS[req.prazo].curto) || 'prazo a combinar';
    const empresa = getEffectiveConfig().nomeEmpresa;
    return (
      'Olá, ' + nome + '! Aqui é do atendimento *' + empresa + '* sobre a sua solicitação de orçamento de *' + str(req.categoria) + '*' +
      ' (' + prazo + '), em ' + str(req.local) + '.\n\n' +
      'Podemos conversar sobre os detalhes e combinar o orçamento?'
    );
  }

  function buildWaLink(phone, message) {
    const number = toWaNumber(phone);
    /* limparTexto evita URIError do encodeURIComponent com surrogates isolados. */
    return 'https://wa.me/' + number + '?text=' + encodeURIComponent(limparTexto(message));
  }

  /* ============================ LocalStorage ================================ */

  function readJSON(key) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  function writeJSON(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      return false;
    }
  }

  function sanitizeRequest(raw) {
    if (!raw || typeof raw !== 'object') return null;

    const status = typeof raw.status === 'string' && STATUS[raw.status] ? raw.status : 'pendente';
    const now = new Date().toISOString();
    const criadoEm = toIsoOrNull(raw.criadoEm) || now;
    const atualizadoEm = toIsoOrNull(raw.atualizadoEm) || criadoEm;

    /* limparTexto remove surrogates isolados; limitarTexto corta por code points. */
    const nome = limitarTexto(limparTexto(raw.nome).trim(), 80);
    const whatsapp = limitarTexto(limparTexto(raw.whatsapp).trim(), 30);
    const categoria = limitarTexto(limparTexto(raw.categoria).trim(), 60);
    const local = limitarTexto(limparTexto(raw.local).trim(), 120);
    const prazoRaw = limitarTexto(limparTexto(raw.prazo).trim(), 40);
    const prazo = PRAZOS[prazoRaw] ? prazoRaw : (prazoRaw || 'flexivel');
    const descricao = limitarTexto(limparTexto(raw.descricao).trim(), 1000);

    if (!nome && !whatsapp && !descricao) return null;

    const rawId = str(raw.id);
    return {
      id: rawId && rawId.length <= 80 ? rawId : generateId(),
      nome: nome,
      whatsapp: whatsapp,
      categoria: categoria,
      local: local,
      prazo: prazo,
      descricao: descricao,
      status: status,
      criadoEm: criadoEm,
      atualizadoEm: atualizadoEm
    };
  }

  const Store = {
    load() {
      const storedRequests = readJSON(STORAGE_KEYS.requests);
      state.requests = Array.isArray(storedRequests)
        ? storedRequests.map(sanitizeRequest).filter(Boolean)
        : [];

      const storedSettings = readJSON(STORAGE_KEYS.settings);
      const storedPhone = storedSettings && typeof storedSettings.whatsappPrestador === 'string' && isValidPhoneBR(storedSettings.whatsappPrestador)
        ? formatPhone(storedSettings.whatsappPrestador)
        : '';
      const storedName = storedSettings ? sanitizeCompanyName(storedSettings.nomeEmpresa) : '';
      state.settings = { whatsappPrestador: storedPhone, nomeEmpresa: storedName };

      /* Parâmetros da URL (?w=NUMERO&empresa=NOME) têm precedência sobre o salvo. */
      state.linkConfig = readLinkConfig();
    },

    saveRequests() {
      const ok = writeJSON(STORAGE_KEYS.requests, state.requests);
      if (!ok) {
        toast('Não foi possível salvar no armazenamento local deste navegador.', 'error');
      }
      return ok;
    },

    saveSettings() {
      const ok = writeJSON(STORAGE_KEYS.settings, state.settings);
      if (!ok) {
        toast('Não foi possível salvar a configuração neste navegador.', 'error');
      }
      return ok;
    },

    add(request) {
      state.requests.unshift(request);
      return this.saveRequests();
    },

    remove(id) {
      const before = state.requests.length;
      state.requests = state.requests.filter((item) => item.id !== id);
      if (state.requests.length === before) return false;
      return this.saveRequests();
    },

    updateStatus(id, status) {
      const request = state.requests.find((item) => item.id === id);
      if (!request || !STATUS[status]) return false;
      request.status = status;
      request.atualizadoEm = new Date().toISOString();
      return this.saveRequests();
    },

    find(id) {
      return state.requests.find((item) => item.id === id) || null;
    },

    sorted() {
      return state.requests
        .slice()
        .sort((a, b) => new Date(b.criadoEm).getTime() - new Date(a.criadoEm).getTime());
    },

    countByStatus() {
      const counts = { pendente: 0, orcado: 0, fechado: 0 };
      state.requests.forEach((item) => {
        if (counts[item.status] != null) counts[item.status] += 1;
      });
      return counts;
    }
  };

  /* ============================ Toast e clipboard =========================== */

  function toast(message, type) {
    const region = $('#toast-region');
    if (!region) return;

    const kind = type || 'success';
    const icons = { success: 'check-circle-2', error: 'alert-circle', info: 'info' };
    const el = document.createElement('div');
    el.className = 'toast toast-' + kind;
    el.innerHTML = '<i data-lucide="' + (icons[kind] || 'info') + '" class="h-4 w-4"></i><span>' + escapeHtml(message) + '</span>';
    region.appendChild(el);
    refreshIcons();

    while (region.children.length > 3) region.removeChild(region.firstElementChild);

    window.setTimeout(() => {
      el.classList.add('is-leaving');
      window.setTimeout(() => {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 240);
    }, 3400);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (error) { /* tenta o fallback abaixo */ }

    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      area.setSelectionRange(0, area.value.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(area);
      return ok;
    } catch (error) {
      return false;
    }
  }

  /* ================================= Modal ================================== */

  const Modal = {
    root: null,
    panel: null,
    content: null,
    lastFocused: null,
    onClose: null,
    isOpen() {
      return !!(this.root && !this.root.hidden);
    },
    init() {
      this.root = $('#modal-root');
      this.panel = $('#modal-panel');
      this.content = $('#modal-content');
      if (!this.root || !this.panel || !this.content) return;

      this.root.addEventListener('mousedown', (event) => {
        if (event.target === this.root) this.close();
      });

      this.panel.addEventListener('click', (event) => {
        const closer = event.target.closest('[data-close-modal]');
        if (closer) this.close();
      });

      this.root.addEventListener('keydown', (event) => {
        if (event.key !== 'Tab' || !this.isOpen()) return;
        const focusables = $$(
          'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          this.panel
        ).filter((el) => el.offsetParent !== null);
        if (!focusables.length) {
          event.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === this.panel)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      });
    },
    open(html, options) {
      if (!this.root || !this.panel || !this.content) return;
      if (!this.isOpen()) this.lastFocused = document.activeElement;
      this.onClose = options && typeof options.onClose === 'function' ? options.onClose : null;
      this.content.innerHTML = html;
      this.root.hidden = false;
      document.body.style.overflow = 'hidden';
      this.panel.scrollTop = 0;
      refreshIcons();

      const target =
        this.panel.querySelector('[data-autofocus]') ||
        this.panel.querySelector('input:not([type="hidden"]), select, textarea, a[href], button:not(.modal-close)') ||
        this.panel;
      window.setTimeout(() => {
        try { target.focus({ preventScroll: true }); } catch (error) { target.focus(); }
      }, 40);
    },
    close() {
      if (!this.isOpen()) return;
      this.root.hidden = true;
      this.content.innerHTML = '';
      document.body.style.overflow = '';
      const callback = this.onClose;
      this.onClose = null;
      const previous = this.lastFocused;
      this.lastFocused = null;
      if (previous && document.contains(previous)) {
        try { previous.focus({ preventScroll: true }); } catch (error) { /* ignora */ }
      }
      if (callback) callback();
    }
  };

  /* ========================= Configuração do prestador ======================= */

  /** Lê e valida os parâmetros white-label da URL (?w=NUMERO&empresa=NOME). */
  function readLinkConfig() {
    const result = { whatsappPrestador: '', nomeEmpresa: '' };
    try {
      const params = new URLSearchParams(window.location.search || '');
      const rawPhone = params.get('w') || params.get('whatsapp') || '';
      if (rawPhone && isValidPhoneBR(rawPhone)) {
        result.whatsappPrestador = formatPhone(rawPhone);
      }
      const rawName = params.get('empresa') || params.get('nome') || '';
      result.nomeEmpresa = sanitizeCompanyName(rawName);
    } catch (error) {
      /* URL inválida: ignora os parâmetros e segue com o fallback */
    }
    return result;
  }

  /**
   * Configuração efetiva: URL (link) > LocalStorage (salvo) > CONFIG (padrão).
   * O número padrão é um exemplo e não passa na validação estrita; por isso
   * a origem é sinalizada em phoneSource ('link' | 'salvo' | 'padrao').
   */
  function getEffectiveConfig() {
    const linkPhone = isValidPhoneBR(state.linkConfig.whatsappPrestador)
      ? formatPhone(state.linkConfig.whatsappPrestador)
      : '';
    const savedPhone = isValidPhoneBR(state.settings.whatsappPrestador)
      ? formatPhone(state.settings.whatsappPrestador)
      : '';

    let whatsappPrestador = CONFIG.whatsappPrestador;
    let phoneSource = 'padrao';
    if (savedPhone) {
      whatsappPrestador = savedPhone;
      phoneSource = 'salvo';
    }
    if (linkPhone) {
      whatsappPrestador = linkPhone;
      phoneSource = 'link';
    }

    const linkName = sanitizeCompanyName(state.linkConfig.nomeEmpresa);
    const savedName = sanitizeCompanyName(state.settings.nomeEmpresa);

    let nomeEmpresa = CONFIG.nomeEmpresa;
    let nameSource = 'padrao';
    if (savedName) {
      nomeEmpresa = savedName;
      nameSource = 'salvo';
    }
    if (linkName) {
      nomeEmpresa = linkName;
      nameSource = 'link';
    }

    return {
      whatsappPrestador: whatsappPrestador,
      nomeEmpresa: nomeEmpresa,
      phoneSource: phoneSource,
      nameSource: nameSource
    };
  }

  /** Remove os parâmetros white-label da URL depois que a configuração é salva. */
  function clearLinkParamsFromUrl() {
    try {
      const url = new URL(window.location.href);
      ['w', 'whatsapp', 'empresa', 'nome'].forEach((key) => url.searchParams.delete(key));
      const query = url.searchParams.toString();
      window.history.replaceState(null, '', url.pathname + (query ? '?' + query : '') + url.hash);
    } catch (error) {
      /* histórico indisponível: mantém a URL como está */
    }
  }

  /** Aplica o nome da empresa (white-label) nos pontos de marca da página. */
  function applyBrand() {
    const nome = getEffectiveConfig().nomeEmpresa;
    document.title = nome + ' — Peça seu orçamento direto no WhatsApp';
    $$('[data-brand-name]').forEach((el) => {
      el.textContent = nome;
      if (el.classList.contains('brand-name')) el.title = nome;
    });
    $$('[data-brand-home]').forEach((link) => {
      link.setAttribute('aria-label', nome + (link.dataset.brandSuffix || ''));
    });
    updateWLGeneratorDefaults();
  }

  function saveProviderConfig(whatsappPrestador, nomeEmpresa) {
    if (!isValidPhoneBR(whatsappPrestador)) return false;
    const phone = formatPhone(whatsappPrestador);
    const name = sanitizeCompanyName(nomeEmpresa) || CONFIG.nomeEmpresa;

    state.settings = { whatsappPrestador: phone, nomeEmpresa: name };
    state.linkConfig = { whatsappPrestador: '', nomeEmpresa: '' };

    const saved = Store.saveSettings();
    if (saved) clearLinkParamsFromUrl();
    applyBrand();
    resetWLGenerator();
    renderConfig();
    renderDashboard();
    return saved;
  }

  function renderConfig() {
    const config = getEffectiveConfig();
    const isExample = config.phoneSource === 'padrao';

    const card = $('#config-card');
    const status = $('#config-status');
    const phoneInput = $('#config-whatsapp');
    const empresaInput = $('#config-empresa');
    const error = $('#config-error');
    const hint = $('#config-hint');

    if (card) {
      card.classList.toggle('config-ok', !isExample);
      card.classList.toggle('config-missing', isExample);
    }

    if (status) {
      if (config.phoneSource === 'link') {
        status.className = 'badge badge-orcado';
        status.innerHTML = '<i data-lucide="link" class="h-3 w-3"></i> Via link';
      } else if (config.phoneSource === 'salvo') {
        status.className = 'badge badge-fechado';
        status.innerHTML = '<i data-lucide="check-circle-2" class="h-3 w-3"></i> Configurado';
      } else {
        status.className = 'badge badge-neutral';
        status.innerHTML = '<i data-lucide="alert-circle" class="h-3 w-3"></i> Número de exemplo';
      }
    }

    if (phoneInput) {
      phoneInput.value = isExample ? '' : formatPhone(config.whatsappPrestador);
      phoneInput.classList.remove('is-invalid');
      phoneInput.removeAttribute('aria-invalid');
    }
    if (empresaInput) {
      empresaInput.value = config.nomeEmpresa;
    }
    if (error) {
      error.hidden = true;
      error.textContent = '';
    }
    if (hint) {
      if (isExample) {
        hint.textContent = 'Número de exemplo em uso. Informe o seu WhatsApp com DDD para receber as solicitações dos clientes.';
      } else if (config.phoneSource === 'link' || config.nameSource === 'link') {
        hint.textContent = 'Personalização recebida pelo link da página. Ao salvar, esses dados passam a valer neste navegador mesmo sem os parâmetros na URL.';
      } else {
        hint.textContent = 'As solicitações dos clientes são enviadas para este WhatsApp. Estes dados ficam salvos apenas neste navegador.';
      }
    }

    const aviso = $('#aviso-whatsapp');
    if (aviso && !isExample) aviso.hidden = true;

    const directCard = $('#direct-wa-card');
    const directLink = $('#direct-wa-link');
    if (directCard && directLink) {
      if (!isExample) {
        directCard.hidden = false;
        directLink.href = buildWaLink(config.whatsappPrestador, DEFAULT_DIRECT_MESSAGE);
      } else {
        directCard.hidden = true;
        directLink.href = '#';
      }
    }

    refreshIcons();
  }

  /* ============================ Formulário ================================== */

  const FIELD_RULES = [
    {
      id: 'nome',
      validate(value) {
        const text = str(value).replace(/\s+/g, ' ');
        if (!text) return 'Informe seu nome.';
        if (text.length < 2) return 'Informe pelo menos 2 caracteres.';
        if (text.length > 80) return 'Use no máximo 80 caracteres.';
        return '';
      }
    },
    {
      id: 'whatsapp',
      validate(value) {
        if (!onlyDigits(value)) return 'Informe seu WhatsApp com DDD.';
        return phoneValidationMessage(value);
      }
    },
    {
      id: 'categoria',
      validate(value) {
        const select = document.getElementById('categoria');
        const exists = select && Array.from(select.options).some((opt) => opt.value === value && opt.value !== '');
        if (!value || !exists) return 'Selecione a categoria do serviço.';
        return '';
      }
    },
    {
      id: 'prazo',
      validate(value) {
        if (!PRAZOS[value]) return 'Informe o prazo ou a urgência do serviço.';
        return '';
      }
    },
    {
      id: 'local',
      validate(value) {
        const text = str(value);
        if (!text) return 'Informe o bairro e a cidade.';
        if (text.length < 3) return 'Informe um local válido, ex.: Centro, São Paulo - SP.';
        if (text.length > 100) return 'Use no máximo 100 caracteres.';
        return '';
      }
    },
    {
      id: 'descricao',
      validate(value) {
        const text = str(value);
        if (!text) return 'Descreva o serviço que você precisa.';
        if (text.length < 10) return 'Descreva com um pouco mais de detalhes (mínimo 10 caracteres).';
        if (text.length > 600) return 'Use no máximo 600 caracteres.';
        return '';
      }
    }
  ];

  function setFieldError(id, message) {
    const input = document.getElementById(id);
    const errorEl = document.getElementById('erro-' + id);
    if (!input || !errorEl) return;

    if (message) {
      input.classList.add('is-invalid');
      input.setAttribute('aria-invalid', 'true');
      errorEl.textContent = message;
      errorEl.hidden = false;
    } else {
      input.classList.remove('is-invalid');
      input.removeAttribute('aria-invalid');
      errorEl.textContent = '';
      errorEl.hidden = true;
    }
  }

  function validateField(rule, value) {
    const message = rule.validate(value);
    setFieldError(rule.id, message);
    return message;
  }

  function validateForm() {
    const data = {};
    let firstInvalid = null;

    FIELD_RULES.forEach((rule) => {
      const input = document.getElementById(rule.id);
      if (!input) return;
      const message = validateField(rule, input.value);
      if (message && !firstInvalid) firstInvalid = input;
      data[rule.id] = str(input.value);
    });

    return { valid: !firstInvalid, firstInvalid: firstInvalid, data: data };
  }

  function updateDescriptionCounter() {
    const textarea = $('#descricao');
    const counter = $('#descricao-count');
    if (!textarea || !counter) return;
    counter.textContent = textarea.value.length + '/' + textarea.maxLength;
    counter.classList.toggle('text-amber-600', textarea.value.length >= textarea.maxLength - 40);
    counter.classList.toggle('text-slate-400', textarea.value.length < textarea.maxLength - 40);
  }

  function resetQuoteForm() {
    const form = $('#quote-form');
    if (!form) return;
    form.reset();
    FIELD_RULES.forEach((rule) => setFieldError(rule.id, ''));
    updateDescriptionCounter();
  }

  function handlePhoneMask(event) {
    const input = event.target;
    const masked = formatPhone(input.value);
    if (input.value !== masked) input.value = masked;
  }

  function handleLiveValidation(event) {
    const target = event.target;
    const rule = FIELD_RULES.find((item) => item.id === target.id);
    if (!rule) return;
    if (target.getAttribute('aria-invalid') === 'true' && !rule.validate(target.value)) {
      setFieldError(rule.id, '');
    }
  }

  function openSuccessModal(record, message, link) {
    state.successMessage = message;
    const html =
      '<div class="text-center">' +
        '<div class="success-ring"><i data-lucide="check" class="h-8 w-8"></i></div>' +
        '<h2 id="modal-title" class="modal-title mt-5">Solicitação pronta!</h2>' +
        '<p class="mt-2 text-sm leading-relaxed text-slate-600">Tudo certo, ' + escapeHtml(firstName(record.nome)) + '! Estamos abrindo o WhatsApp do profissional em uma nova aba com sua mensagem pronta. Se a janela não abrir, toque no botão abaixo.</p>' +
      '</div>' +
      '<div class="wa-preview mt-5">' +
        '<p class="text-[11px] font-bold uppercase tracking-wider text-emerald-700/80">Prévia da mensagem</p>' +
        '<pre id="success-preview"></pre>' +
      '</div>' +
      '<div class="mt-5 grid gap-2 sm:grid-cols-2">' +
        '<a href="' + escapeHtml(link) + '" target="_blank" rel="noopener" class="btn btn-whatsapp btn-lg" data-autofocus><i data-lucide="send" class="h-5 w-5"></i> Abrir WhatsApp</a>' +
        '<button type="button" class="btn btn-ghost btn-lg" data-action="copy-success-message"><i data-lucide="copy" class="h-4 w-4"></i> Copiar mensagem</button>' +
      '</div>' +
      '<button type="button" class="btn btn-ghost mt-2 w-full" data-close-modal>Fazer nova solicitação</button>' +
      '<p class="mt-4 text-center text-xs leading-relaxed text-slate-500">Uma cópia desta solicitação ficou salva no painel local deste dispositivo (histórico). O envio acontece pelo WhatsApp do profissional.</p>';

    Modal.open(html);
    const preview = $('#success-preview');
    if (preview) preview.textContent = message;
  }

  function finalizeSubmission(data) {
    const now = new Date().toISOString();
    const record = {
      id: generateId(),
      nome: data.nome.replace(/\s+/g, ' '),
      whatsapp: formatPhone(data.whatsapp),
      categoria: data.categoria,
      local: data.local.replace(/\s+/g, ' '),
      prazo: data.prazo,
      descricao: data.descricao,
      status: 'pendente',
      criadoEm: now,
      atualizadoEm: now
    };

    /* Sem modal de configuração: o pedido vai direto para o WhatsApp efetivo. */
    const config = getEffectiveConfig();

    const saved = Store.add(record);
    const message = buildQuoteMessage(record);
    const link = buildWaLink(config.whatsappPrestador, message);

    /* Abre o WhatsApp ainda dentro do gesto do usuário (evita bloqueio de pop-up). */
    try {
      window.open(link, '_blank', 'noopener');
    } catch (error) { /* o modal de sucesso oferece o link novamente */ }

    resetQuoteForm();
    renderDashboard();
    openSuccessModal(record, message, link);

    if (!saved) {
      toast('A solicitação não pôde ser salva no painel (armazenamento indisponível).', 'error');
    }
  }

  function initQuoteForm() {
    const form = $('#quote-form');
    if (!form) return;

    const whatsappInput = $('#whatsapp');
    if (whatsappInput) whatsappInput.addEventListener('input', handlePhoneMask);

    form.addEventListener('input', handleLiveValidation);
    form.addEventListener('change', handleLiveValidation);

    const descricao = $('#descricao');
    if (descricao) descricao.addEventListener('input', updateDescriptionCounter);
    updateDescriptionCounter();

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const result = validateForm();

      if (!result.valid) {
        toast('Revise os campos destacados antes de enviar.', 'error');
        if (result.firstInvalid) {
          result.firstInvalid.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
          try { result.firstInvalid.focus({ preventScroll: true }); } catch (error) { result.firstInvalid.focus(); }
        }
        return;
      }

      /* Nunca envia pedidos para o número de exemplo. */
      if (getEffectiveConfig().phoneSource === 'padrao') {
        const aviso = $('#aviso-whatsapp');
        if (aviso) {
          aviso.hidden = false;
          aviso.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
        }
        toast('Envio bloqueado: o WhatsApp do prestador ainda não foi configurado.', 'error');
        return;
      }

      finalizeSubmission(result.data);
    });
  }

  function initServiceCards() {
    $$('.service-card').forEach((card) => {
      card.addEventListener('click', () => {
        const categoria = card.dataset.categoria || '';
        const select = $('#categoria');

        if (select && Array.from(select.options).some((opt) => opt.value === categoria)) {
          select.value = categoria;
          setFieldError('categoria', '');
          const wrap = select.closest('.select-wrap');
          if (wrap) {
            wrap.classList.remove('flash-highlight');
            void wrap.offsetWidth;
            wrap.classList.add('flash-highlight');
          }
        }

        const section = $('#orcamento');
        if (section) {
          section.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
        }

        const nome = $('#nome');
        if (nome && !nome.value.trim()) {
          window.setTimeout(() => {
            const active = document.activeElement;
            if (active === card || active === document.body) {
              try { nome.focus({ preventScroll: true }); } catch (error) { nome.focus(); }
            }
          }, prefersReducedMotion() ? 0 : 550);
        }
      });
    });
  }

  /* ================================ Painel ================================== */

  function sortedRequests() {
    return Store.sorted();
  }

  function getFilteredRequests() {
    const terms = normalizeText(state.search).split(/\s+/).filter(Boolean);

    return sortedRequests().filter((req) => {
      if (state.filter !== 'todas' && req.status !== state.filter) return false;
      if (!terms.length) return true;
      const haystack = normalizeText(
        [req.nome, req.whatsapp, req.categoria, req.local, req.descricao, (PRAZOS[req.prazo] && PRAZOS[req.prazo].label) || ''].join(' ')
      );
      return terms.every((term) => haystack.indexOf(term) !== -1);
    });
  }

  function statCard(icon, label, value, tone) {
    return (
      '<div class="stat-card">' +
        '<span class="stat-icon ' + (tone || '') + '"><i data-lucide="' + icon + '" class="h-4 w-4"></i></span>' +
        '<div class="min-w-0"><p class="stat-value">' + value + '</p><p class="stat-label">' + label + '</p></div>' +
      '</div>'
    );
  }

  function renderStats() {
    const grid = $('#stats-grid');
    if (!grid) return;
    const counts = Store.countByStatus();
    const total = state.requests.length;
    grid.innerHTML =
      statCard('inbox', 'Total recebido', total, '') +
      statCard('hourglass', 'Pendentes', counts.pendente, 'stat-icon-amber') +
      statCard('file-text', 'Orçados', counts.orcado, 'stat-icon-sky') +
      statCard('check-circle-2', 'Fechados', counts.fechado, 'stat-icon-brand');
  }

  function renderCounts() {
    const counts = Store.countByStatus();
    const total = state.requests.length;
    $$('[data-count]').forEach((el) => {
      const key = el.dataset.count;
      el.textContent = key === 'todas' ? total : (counts[key] || 0);
    });
  }

  function renderFilterState() {
    $$('.filter-tab').forEach((tab) => {
      const active = tab.dataset.filter === state.filter;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function emptyStateHtml() {
    if (!state.requests.length) {
      return (
        '<div class="empty-state">' +
          '<span class="empty-icon"><i data-lucide="inbox" class="h-6 w-6"></i></span>' +
          '<h3 class="text-base font-extrabold text-ink-900">Nenhuma solicitação por aqui ainda</h3>' +
          '<p class="max-w-md text-sm leading-relaxed text-slate-600">Este painel guarda o histórico das solicitações preenchidas neste dispositivo. Os pedidos dos clientes chegam direto no seu WhatsApp. Você também pode cadastrar uma solicitação manualmente pelo formulário.</p>' +
          '<button type="button" class="btn btn-primary btn-sm mt-2" data-action="go-form"><i data-lucide="plus" class="h-4 w-4"></i> Cadastrar solicitação</button>' +
        '</div>'
      );
    }
    return (
      '<div class="empty-state">' +
        '<span class="empty-icon"><i data-lucide="search" class="h-6 w-6"></i></span>' +
        '<h3 class="text-base font-extrabold text-ink-900">Nada encontrado com esses filtros</h3>' +
        '<p class="max-w-md text-sm leading-relaxed text-slate-600">Tente outro termo de busca ou selecione um status diferente para ver suas solicitações.</p>' +
        '<button type="button" class="btn btn-ghost btn-sm mt-2" data-action="clear-filters"><i data-lucide="x" class="h-4 w-4"></i> Limpar filtros</button>' +
      '</div>'
    );
  }

  function requestCardHtml(req) {
    const status = STATUS[req.status] ? req.status : 'pendente';
    const prazo = PRAZOS[req.prazo] || { label: str(req.prazo) || 'A combinar' };
    const urgente = req.prazo === 'urgente';
    const clientMessage = buildClientMessage(req);
    const waLink = buildWaLink(req.whatsapp, clientMessage);
    const id = escapeHtml(req.id);
    const criado = formatDateTime(req.criadoEm);
    const atualizado = req.atualizadoEm && req.atualizadoEm !== req.criadoEm
      ? ' · Status atualizado em ' + escapeHtml(formatDateTime(req.atualizadoEm))
      : '';

    const options = STATUS_ORDER.map((key) =>
      '<option value="' + key + '"' + (key === status ? ' selected' : '') + '>' + STATUS[key].label + '</option>'
    ).join('');

    return (
      '<article class="request-card" data-status="' + status + '" data-id="' + id + '">' +
        '<div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">' +
          '<div class="flex min-w-0 items-start gap-3">' +
            '<span class="avatar" aria-hidden="true">' + escapeHtml(initials(req.nome)) + '</span>' +
            '<div class="min-w-0">' +
              '<div class="flex flex-wrap items-center gap-x-2 gap-y-1">' +
                '<h3 class="break-words text-base font-extrabold tracking-tight text-ink-900">' + escapeHtml(req.nome || 'Sem nome') + '</h3>' +
                '<span class="badge badge-' + status + '">' + STATUS[status].label + '</span>' +
              '</div>' +
              '<p class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">' +
                '<span class="inline-flex items-center gap-1"><i data-lucide="phone" class="h-3.5 w-3.5"></i> ' + escapeHtml(req.whatsapp || 'WhatsApp não informado') + '</span>' +
                '<span class="inline-flex items-center gap-1" title="' + escapeHtml(criado) + '"><i data-lucide="clock" class="h-3.5 w-3.5"></i> ' + escapeHtml(relativeTime(req.criadoEm)) + '</span>' +
              '</p>' +
            '</div>' +
          '</div>' +
          '<div class="flex shrink-0 items-center">' +
            '<label class="sr-only" for="status-' + id + '">Status da solicitação de ' + escapeHtml(req.nome) + '</label>' +
            '<select id="status-' + id + '" class="status-select" data-status="' + status + '" data-action="status" data-id="' + id + '">' + options + '</select>' +
          '</div>' +
        '</div>' +

        '<div class="mt-4 flex flex-wrap items-center gap-2">' +
          '<span class="chip"><i data-lucide="wrench" class="h-3.5 w-3.5"></i> ' + escapeHtml(req.categoria || 'Serviço não informado') + '</span>' +
          '<span class="chip"><i data-lucide="map-pin" class="h-3.5 w-3.5"></i> ' + escapeHtml(req.local || 'Local não informado') + '</span>' +
          '<span class="chip' + (urgente ? ' chip-urgente' : '') + '"><i data-lucide="' + (urgente ? 'flame' : 'calendar-clock') + '" class="h-3.5 w-3.5"></i> ' + escapeHtml(prazo.label) + '</span>' +
        '</div>' +

        '<p class="request-description mt-3">' + (req.descricao ? escapeHtml(req.descricao) : '<span class="text-slate-400">Sem descrição.</span>') + '</p>' +

        '<div class="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">' +
          '<a href="' + escapeHtml(waLink) + '" target="_blank" rel="noopener" class="btn btn-whatsapp btn-sm"><i data-lucide="message-circle" class="h-4 w-4"></i> Chamar no WhatsApp</a>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-action="copy" data-id="' + id + '"><i data-lucide="copy" class="h-4 w-4"></i> Copiar detalhes</button>' +
          '<button type="button" class="btn btn-danger-ghost btn-sm sm:ml-auto" data-action="delete" data-id="' + id + '" aria-label="Excluir solicitação de ' + escapeHtml(req.nome) + '"><i data-lucide="trash-2" class="h-4 w-4"></i> Excluir</button>' +
        '</div>' +

        '<p class="mt-3 text-[11px] leading-relaxed text-slate-400">Recebida em ' + escapeHtml(criado) + atualizado + '</p>' +
      '</article>'
    );
  }

  function renderList() {
    const list = $('#requests-list');
    if (!list) return;
    const items = getFilteredRequests();
    list.innerHTML = items.length ? items.map(requestCardHtml).join('') : emptyStateHtml();
  }

  function renderDashboard() {
    renderStats();
    renderCounts();
    renderFilterState();
    renderList();
    refreshIcons();
  }

  function goToSection(id) {
    const targetHash = '#' + id;
    if (location.hash === targetHash) {
      route();
    } else {
      location.hash = targetHash;
    }
  }

  function clearDashboardFilters() {
    state.filter = 'todas';
    state.search = '';
    const search = $('#search-input');
    if (search) search.value = '';
    renderDashboard();
  }

  function openDeleteModal(id) {
    const req = Store.find(id);
    if (!req) {
      toast('Solicitação não encontrada.', 'error');
      renderDashboard();
      return;
    }

    const html =
      '<div class="flex items-start gap-4">' +
        '<span class="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-rose-50 text-rose-600"><i data-lucide="trash-2" class="h-5 w-5"></i></span>' +
        '<div class="min-w-0">' +
          '<h2 id="modal-title" class="modal-title">Excluir solicitação?</h2>' +
          '<p class="mt-2 text-sm leading-relaxed text-slate-600">Você está prestes a excluir a solicitação de <strong class="text-ink-900">' + escapeHtml(req.nome || 'cliente') + '</strong> (' + escapeHtml(req.categoria || 'serviço') + '). Essa ação não pode ser desfeita.</p>' +
        '</div>' +
      '</div>' +
      '<div class="mt-6 grid grid-cols-2 gap-2">' +
        '<button type="button" class="btn btn-ghost" data-close-modal data-autofocus>Cancelar</button>' +
        '<button type="button" class="btn btn-danger" data-action="confirm-delete" data-id="' + escapeHtml(req.id) + '"><i data-lucide="trash-2" class="h-4 w-4"></i> Excluir</button>' +
      '</div>';

    Modal.open(html);
  }

  function handleStatusChange(select) {
    const id = select.dataset.id;
    const newStatus = select.value;
    if (!STATUS[newStatus]) return;

    const ok = Store.updateStatus(id, newStatus);
    if (!ok) {
      renderDashboard();
      return;
    }
    renderDashboard();
    toast('Status atualizado para “' + STATUS[newStatus].label + '”.', 'success');
  }

  async function handleCopyRequest(id) {
    const req = Store.find(id);
    if (!req) {
      toast('Solicitação não encontrada.', 'error');
      return;
    }
    const ok = await copyText(buildQuoteMessage(req));
    toast(ok ? 'Detalhes copiados para a área de transferência.' : 'Não foi possível copiar. Selecione o texto manualmente.', ok ? 'success' : 'error');
  }

  function handleDelete(id) {
    const ok = Store.remove(id);
    Modal.close();
    if (ok) {
      renderDashboard();
      toast('Solicitação excluída.', 'info');
    } else {
      renderDashboard();
    }
  }

  /* ========================= Exportação / importação ======================== */

  function csvCell(value) {
    let text = limparTexto(value);
    /* Evita que planilhas interpretem o conteúdo como fórmula. */
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }

  function downloadFile(content, filename, mime) {
    try {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.rel = 'noopener';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      return true;
    } catch (error) {
      return false;
    }
  }

  function exportCsv() {
    if (!state.requests.length) {
      toast('Não há solicitações para exportar ainda.', 'info');
      return;
    }
    const header = ['ID', 'Recebido em', 'Status', 'Nome', 'WhatsApp', 'Categoria', 'Bairro/Cidade', 'Prazo', 'Descricao'];
    const rows = sortedRequests().map((req) => [
      req.id,
      formatDateTime(req.criadoEm),
      STATUS[req.status].label,
      req.nome,
      req.whatsapp,
      req.categoria,
      req.local,
      (PRAZOS[req.prazo] && PRAZOS[req.prazo].label) || req.prazo,
      req.descricao
    ]);
    const csv = [header].concat(rows).map((cols) => cols.map(csvCell).join(';')).join('\r\n');

    const ok = downloadFile('\uFEFF' + csv, 'orcafacil-solicitacoes-' + dateStamp() + '.csv', 'text/csv;charset=utf-8');
    toast(ok ? 'Backup em CSV exportado.' : 'Não foi possível gerar o arquivo CSV.', ok ? 'success' : 'error');
  }

  function exportJson() {
    const config = getEffectiveConfig();
    const payload = {
      app: 'OrçaFácil',
      versao: 1,
      exportadoEm: new Date().toISOString(),
      config: {
        whatsappPrestador: config.whatsappPrestador || '',
        nomeEmpresa: config.nomeEmpresa || ''
      },
      solicitacoes: sortedRequests()
    };
    const content = JSON.stringify(payload, null, 2);
    const ok = downloadFile(content, 'orcafacil-backup-' + dateStamp() + '.json', 'application/json;charset=utf-8');
    if (!ok) {
      toast('Não foi possível gerar o arquivo JSON.', 'error');
      return;
    }
    toast(state.requests.length ? 'Backup em JSON exportado.' : 'Backup em JSON exportado (ainda sem solicitações).', 'success');
  }

  function handleImportFile(file) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast('Arquivo muito grande. Use um backup do OrçaFácil de até 2 MB.', 'error');
      return;
    }

    const reader = new FileReader();

    reader.onerror = () => {
      toast('Não foi possível ler o arquivo selecionado.', 'error');
    };

    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        const list = Array.isArray(parsed)
          ? parsed
          : (parsed && Array.isArray(parsed.solicitacoes) ? parsed.solicitacoes : null);

        if (!list) {
          toast('Arquivo inválido. Selecione um backup JSON exportado pelo OrçaFácil.', 'error');
          return;
        }

        const existingIds = new Set(state.requests.map((item) => item.id));
        const imported = [];

        list.forEach((raw) => {
          const clean = sanitizeRequest(raw);
          if (!clean || existingIds.has(clean.id)) return;
          existingIds.add(clean.id);
          imported.push(clean);
        });

        if (!imported.length) {
          toast('Nenhuma solicitação nova foi encontrada no backup.', 'info');
          return;
        }

        state.requests = imported.concat(state.requests);
        Store.saveRequests();

        const config = !Array.isArray(parsed) && parsed && parsed.config ? parsed.config : null;
        if (config && typeof config === 'object') {
          const phone = state.settings.whatsappPrestador ||
            (isValidPhoneBR(config.whatsappPrestador) ? formatPhone(config.whatsappPrestador) : '');
          const name = state.settings.nomeEmpresa || sanitizeCompanyName(config.nomeEmpresa);
          const phoneChanged = phone && phone !== state.settings.whatsappPrestador;
          const nameChanged = name && name !== state.settings.nomeEmpresa;
          if (phoneChanged || nameChanged) {
            state.settings = {
              whatsappPrestador: phone || state.settings.whatsappPrestador,
              nomeEmpresa: name || state.settings.nomeEmpresa || CONFIG.nomeEmpresa
            };
            Store.saveSettings();
            applyBrand();
            renderConfig();
          }
        }

        renderDashboard();
        toast(imported.length + ' solicitação(ões) importada(s) do backup.', 'success');
      } catch (error) {
        toast('Não foi possível ler o backup. Verifique se o arquivo JSON é válido.', 'error');
      }
    };

    reader.readAsText(file, 'utf-8');
  }

  /* ========================= Gerador White-Label ========================== */

  function updateWLGeneratorDefaults() {
    const config = getEffectiveConfig();
    const wlEmpresa = $('#wl-empresa');
    const wlWhatsapp = $('#wl-whatsapp');
    const wlUrlBase = $('#wl-url-base');

    if (wlEmpresa && !wlEmpresa.value) {
      wlEmpresa.value = config.nomeEmpresa === CONFIG.nomeEmpresa ? '' : config.nomeEmpresa;
    }
    if (wlWhatsapp && !wlWhatsapp.value) {
      const isExample = config.phoneSource === 'padrao';
      wlWhatsapp.value = isExample ? '' : formatPhone(config.whatsappPrestador);
    }
    if (wlUrlBase && !wlUrlBase.value) {
      try {
        const url = new URL(window.location.href);
        wlUrlBase.value = url.origin + url.pathname.replace(/\/+$/, '');
      } catch (e) {
        wlUrlBase.value = window.location.origin;
      }
    }
  }

  /** Recarrega o gerador com a configuração atual e descarta o link e o QR Code antigos. */
  function resetWLGenerator() {
    ['#wl-empresa', '#wl-whatsapp', '#wl-generated-url'].forEach((selector) => {
      const input = $(selector);
      if (input) input.value = '';
    });
    const result = $('#wl-result');
    if (result) result.hidden = true;
    const qrContainer = $('#wl-qr-container');
    if (qrContainer) qrContainer.hidden = true;
    const qrElement = $('#wl-qrcode');
    if (qrElement) qrElement.innerHTML = '';
    const testLink = $('#btn-wl-test');
    if (testLink) testLink.href = '#';
    state.qrcode = null;
    updateWLGeneratorDefaults();
  }

  function generateWL() {
    const wlEmpresa = $('#wl-empresa');
    const wlWhatsapp = $('#wl-whatsapp');
    const wlUrlBase = $('#wl-url-base');
    const wlResult = $('#wl-result');
    const wlGeneratedUrl = $('#wl-generated-url');
    const wlQrContainer = $('#wl-qr-container');
    const btnWlTest = $('#btn-wl-test');

    if (!wlEmpresa || !wlWhatsapp || !wlUrlBase || !wlGeneratedUrl || !wlResult) return;

    const empresa = sanitizeCompanyName(wlEmpresa.value);
    const whatsapp = onlyDigits(wlWhatsapp.value);

    if (!whatsapp || !isValidPhoneBR(whatsapp)) {
      toast('Informe um WhatsApp válido para o gerador.', 'error');
      wlWhatsapp.focus();
      return;
    }

    let baseUrl = wlUrlBase.value.trim().replace(/\/+$/, '');
    if (!baseUrl.startsWith('http')) baseUrl = 'https://' + baseUrl;

    try {
      const url = new URL(baseUrl);
      url.searchParams.set('w', whatsapp);
      if (empresa) url.searchParams.set('empresa', empresa);
      
      const finalUrl = url.toString();
      wlGeneratedUrl.value = finalUrl;
      wlResult.hidden = false;
      
      if (btnWlTest) btnWlTest.href = finalUrl;

      // Gerar QR Code
      const qrElement = $('#wl-qrcode');
      if (qrElement && window.QRCode) {
        qrElement.innerHTML = '';
        state.qrcode = new window.QRCode(qrElement, {
          text: finalUrl,
          width: 180,
          height: 180,
          colorDark: '#111c2e',
          colorLight: '#ffffff',
          correctLevel: window.QRCode.CorrectLevel.H
        });
        if (wlQrContainer) wlQrContainer.hidden = false;
      }

      toast('Link e QR Code gerados!', 'success');
    } catch (e) {
      toast('URL base inválida.', 'error');
      wlUrlBase.focus();
    }
  }

  async function downloadQRCode() {
    const qrImg = $('#wl-qrcode img');
    if (!qrImg) return;

    try {
      const response = await fetch(qrImg.src);
      const blob = await response.blob();
      const config = getEffectiveConfig();
      const name = sanitizeCompanyName($('#wl-empresa').value) || config.nomeEmpresa;
      const filename = 'qrcode-orcafacil-' + normalizeText(name).replace(/\s+/g, '-') + '.png';
      downloadFile(blob, filename, 'image/png');
    } catch (e) {
      toast('Não foi possível baixar o QR Code.', 'error');
    }
  }

  /* ============================ Navegação / roteador ======================== */

  function closeMenu() {
    const menu = $('#mobile-menu');
    const button = $('#btn-menu');
    if (!menu || !button) return;
    menu.classList.add('hidden');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-label', 'Abrir menu de navegação');
  }

  function toggleMenu() {
    const menu = $('#mobile-menu');
    const button = $('#btn-menu');
    if (!menu || !button) return;
    const willOpen = menu.classList.contains('hidden');
    menu.classList.toggle('hidden', !willOpen);
    button.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    button.setAttribute('aria-label', willOpen ? 'Fechar menu de navegação' : 'Abrir menu de navegação');
  }

  function isPainelView() {
    return location.hash === '#painel';
  }

  function route() {
    const site = $('#view-site');
    const painel = $('#view-painel');
    if (!site || !painel) return;

    const showPainel = isPainelView();
    site.hidden = showPainel;
    painel.hidden = !showPainel;
    $$('[data-nav-painel]').forEach((link) => link.classList.toggle('is-active', showPainel));
    closeMenu();

    if (showPainel) {
      renderDashboard();
      updateWLGeneratorDefaults();
      window.scrollTo(0, 0);
      return;
    }

    const id = location.hash.replace(/^#/, '');
    if (!id || id === 'inicio') {
      if (id === 'inicio') window.scrollTo(0, 0);
      return;
    }
    const target = document.getElementById(id);
    if (target) {
      window.requestAnimationFrame(() => {
        target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
      });
    }
  }

  function initReveal() {
    const items = $$('[data-reveal]');
    if (!items.length) return;

    if (!('IntersectionObserver' in window) || prefersReducedMotion()) {
      items.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    document.documentElement.classList.add('reveal-ready');

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -36px 0px' });

    items.forEach((el) => observer.observe(el));
  }

  /* ================================= Eventos ================================ */

  function bindEvents() {
    /* Roteamento por hash (#painel x site) */
    window.addEventListener('hashchange', route);

    /* Menu mobile */
    const btnMenu = $('#btn-menu');
    if (btnMenu) btnMenu.addEventListener('click', toggleMenu);
    $$('#mobile-menu a').forEach((link) => link.addEventListener('click', closeMenu));

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (Modal.isOpen()) {
          Modal.close();
        } else {
          closeMenu();
        }
      }
    });

    /* Ações dentro do modal */
    if (Modal.content) {
      Modal.content.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-action]');
        if (!button) return;
        const action = button.dataset.action;

        if (action === 'copy-success-message') {
          const ok = await copyText(state.successMessage || '');
          toast(ok ? 'Mensagem copiada para a área de transferência.' : 'Não foi possível copiar a mensagem.', ok ? 'success' : 'error');
        } else if (action === 'confirm-delete') {
          handleDelete(button.dataset.id || '');
        }
      });
    }

    /* Configuração do prestador (WhatsApp + nome da empresa) */
    const configForm = $('#config-form');
    const configInput = $('#config-whatsapp');
    const configEmpresa = $('#config-empresa');
    const configError = $('#config-error');

    function setConfigError(message) {
      if (!configInput || !configError) return;
      if (message) {
        configInput.classList.add('is-invalid');
        configInput.setAttribute('aria-invalid', 'true');
        configError.textContent = message;
        configError.hidden = false;
      } else {
        configInput.classList.remove('is-invalid');
        configInput.removeAttribute('aria-invalid');
        configError.textContent = '';
        configError.hidden = true;
      }
    }

    if (configInput) {
      configInput.addEventListener('input', () => {
        configInput.value = formatPhone(configInput.value);
        if (configInput.getAttribute('aria-invalid') === 'true' && isValidPhoneBR(configInput.value)) {
          setConfigError('');
        }
      });
    }
    if (configForm) {
      configForm.addEventListener('submit', (event) => {
        event.preventDefault();
        if (!configInput) return;

        const message = isValidPhoneBR(configInput.value)
          ? ''
          : (phoneValidationMessage(configInput.value) || 'Informe um WhatsApp válido com DDD (10 ou 11 dígitos). Ex.: (11) 99999-0000.');
        if (message) {
          setConfigError(message);
          configInput.focus();
          return;
        }

        setConfigError('');
        const saved = saveProviderConfig(configInput.value, configEmpresa ? configEmpresa.value : '');
        if (saved) toast('Configuração salva com sucesso.', 'success');
      });
    }

    /* Filtros de status */
    $$('.filter-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const filter = tab.dataset.filter || 'todas';
        if (filter !== 'todas' && !STATUS[filter]) return;
        state.filter = filter;
        renderDashboard();
        /* mantém a aba clicada visível na barra de filtros com rolagem horizontal */
        try { tab.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (error) { /* ignora */ }
      });
    });

    /* Busca */
    const search = $('#search-input');
    if (search) {
      search.addEventListener('input', () => {
        state.search = search.value;
        renderCounts();
        renderFilterState();
        renderList();
        refreshIcons();
      });
    }

    /* Ações da lista */
    const list = $('#requests-list');
    if (list) {
      list.addEventListener('change', (event) => {
        const select = event.target.closest('select[data-action="status"]');
        if (select) handleStatusChange(select);
      });

      list.addEventListener('click', (event) => {
        const trigger = event.target.closest('[data-action]');
        if (!trigger || trigger.tagName === 'SELECT') return;
        const action = trigger.dataset.action;

        if (action === 'copy') {
          handleCopyRequest(trigger.dataset.id || '');
        } else if (action === 'delete') {
          openDeleteModal(trigger.dataset.id || '');
        } else if (action === 'clear-filters') {
          clearDashboardFilters();
        } else if (action === 'go-form') {
          goToSection('orcamento');
        }
      });
    }

    /* Exportação e importação */
    const btnCsv = $('#btn-export-csv');
    if (btnCsv) btnCsv.addEventListener('click', exportCsv);
    const btnJson = $('#btn-export-json');
    if (btnJson) btnJson.addEventListener('click', exportJson);

    const importInput = $('#input-import');
    if (importInput) {
      importInput.addEventListener('change', () => {
        const file = importInput.files && importInput.files[0];
        handleImportFile(file);
        importInput.value = '';
      });
    }

    /* Gerador White-Label */
    const wlForm = $('#wl-generator-form');
    if (wlForm) {
      wlForm.addEventListener('submit', (e) => {
        e.preventDefault();
        generateWL();
      });
    }

    const wlWhatsapp = $('#wl-whatsapp');
    if (wlWhatsapp) {
      wlWhatsapp.addEventListener('input', () => {
        wlWhatsapp.value = formatPhone(wlWhatsapp.value);
      });
    }

    const btnWlCopy = $('#btn-wl-copy');
    if (btnWlCopy) {
      btnWlCopy.addEventListener('click', async () => {
        const urlInput = $('#wl-generated-url');
        if (urlInput) {
          const ok = await copyText(urlInput.value);
          toast(ok ? 'Link copiado!' : 'Erro ao copiar.', ok ? 'success' : 'error');
        }
      });
    }

    const btnWlDownload = $('#btn-wl-download-qr');
    if (btnWlDownload) {
      btnWlDownload.addEventListener('click', downloadQRCode);
    }

    /* Sincroniza entre abas do mesmo navegador */
    window.addEventListener('storage', (event) => {
      if (event.key === null || event.key === STORAGE_KEYS.requests || event.key === STORAGE_KEYS.settings) {
        Store.load();
        applyBrand();
        renderConfig();
        if (isPainelView()) renderDashboard();
      }
    });
  }

  /* ================================== Init ================================== */

  function init() {
    Store.load();
    Modal.init();
    applyBrand();
    renderConfig();
    renderDashboard();
    initQuoteForm();
    initServiceCards();
    initReveal();
    bindEvents();

    const year = $('#ano-atual');
    if (year) year.textContent = String(new Date().getFullYear());

    route();
    refreshIcons();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
