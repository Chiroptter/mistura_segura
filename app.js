(function () {
  "use strict";

  const LOCAL_DATA = window.MISTURA_DATA || { products: [], rules: [], classes: [] };
  const CONFIG = window.MISTURA_CONFIG || { appsScriptUrl: "" };
  const productA = document.getElementById("product-a");
  const productB = document.getElementById("product-b");
  const cardA = document.getElementById("product-a-card");
  const cardB = document.getElementById("product-b-card");
  const result = document.getElementById("compatibility-result");
  const dataStatus = document.getElementById("data-status");

  let database = LOCAL_DATA;
  let productIndex = new Map();

  const severityRank = { alta: 3, elevado: 3, média: 2, media: 2, baixa: 1 };
  const references = {
    general: {
      label: "CDC · uso seguro de produtos com alvejante",
      url: "https://www.cdc.gov/hygiene/about/cleaning-and-disinfecting-with-bleach.html",
    },
    chlorine: {
      label: "ATSDR · hipoclorito de sódio",
      url: "https://wwwn.cdc.gov/TSP/MMG/MMGDetails.aspx?mmgid=927&toxid=192",
    },
    anvisa: {
      label: "Anvisa · Disque-Intoxicação",
      url: "https://www.gov.br/anvisa/pt-br/assuntos/agrotoxicos/disque-intoxicacao",
    },
  };
  const PRODUCT_IMAGES = {
    P01: "assets/bleach-product.jpg",
    P02: "assets/vinegar.jpg",
    P03: "assets/disinfectant.jpg",
    P04: "assets/detergent.jpg",
    P05: "assets/alcohol-product.jpg",
    P06: "assets/glass-cleaner.jpg",
    P07: "assets/multiuse-cleaner.jpg",
    P08: "assets/degreaser.jpg",
    P09: "assets/bleach-product.jpg",
    P10: "assets/acid.jpg",
    P11: "assets/caustic-product.jpg",
    P12: "assets/oven-cleaner.jpg",
    P13: "assets/powder-soap-washer.jpg",
    P14: "assets/liquid-laundry-soap.jpg",
    P15: "assets/bar-soap.jpg",
    P16: "assets/softener.jpg",
    P17: "assets/hydrogen-peroxide.jpg",
    P18: "assets/hydrogen-peroxide.jpg",
    P19: "assets/bicarbonate.jpg",
  };

  function escapeHTML(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[char]);
  }

  function safeExternalUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
    } catch (_) {
      return "";
    }
  }

  function productRiskIcons(product) {
    const icons = [];
    if (product.inhalationRisk && !/^não/i.test(product.inhalationRisk.trim())) {
      icons.push('<span class="product-risk-chip"><span class="round-crop product-risk-avatar"><img src="assets/lungs-green.jpg" alt=""></span>Inalação</span>');
    }
    if (product.skinEyesRisk && !/^não/i.test(product.skinEyesRisk.trim())) {
      icons.push('<span class="product-risk-chip"><span class="round-crop product-risk-avatar"><img src="assets/eye-icon.png" alt=""></span>Pele e olhos</span>');
    }
    return icons.length ? `<div class="product-risk-icons" aria-label="Vias de exposição indicadas na base">${icons.join("")}</div>` : "";
  }

  function healthIcons(rule) {
    const risks = String(rule.healthRisks || "").toLocaleLowerCase("pt-BR");
    const icons = [];
    if (/(respirat|pulm|inala|tosse|falta de ar|sufoc|vias aéreas)/.test(risks)) {
      icons.push('<span class="round-crop health-avatar"><img src="assets/lungs-photo.jpg" alt="Sistema respiratório pode ser afetado" loading="lazy"></span>');
    }
    if (/(olho|ocular|ardência|irrita.*mucosa|lacrima)/.test(risks)) {
      icons.push('<span class="round-crop health-avatar"><img src="assets/eye-icon.png" alt="Olhos podem ser afetados" loading="lazy"></span>');
    }
    if (/(tontura|náusea|nausea|dor de cabeça|sistema nervoso|neurológ)/.test(risks)) {
      icons.push('<span class="round-crop health-avatar"><img src="assets/brain-health.jpg" alt="Sistema nervoso pode ser afetado" loading="lazy"></span>');
    }
    return icons.length ? `<div class="health-icon-row" aria-label="Possíveis sistemas afetados">${icons.join("")}</div>` : "";
  }

  function setStatus(label, kind) {
    dataStatus.textContent = label;
    dataStatus.classList.remove("is-live", "is-local");
    if (kind) dataStatus.classList.add(kind);
  }

  function loadRemoteData(url) {
    return new Promise((resolve, reject) => {
      const callbackName = `misturaData_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const script = document.createElement("script");
      const separator = url.includes("?") ? "&" : "?";
      let timer;

      function cleanup() {
        window.clearTimeout(timer);
        delete window[callbackName];
        script.remove();
      }

      window[callbackName] = (payload) => {
        cleanup();
        if (payload && Array.isArray(payload.products) && Array.isArray(payload.rules)) resolve(payload);
        else reject(new Error("A API retornou um formato inesperado."));
      };
      script.onerror = () => {
        cleanup();
        reject(new Error("Não foi possível carregar a API."));
      };
      timer = window.setTimeout(() => {
        cleanup();
        reject(new Error("A API não respondeu a tempo."));
      }, 9000);
      script.src = `${url}${separator}callback=${encodeURIComponent(callbackName)}`;
      document.head.appendChild(script);
    });
  }

  async function initialize() {
    if (CONFIG.appsScriptUrl && /^https:\/\//i.test(CONFIG.appsScriptUrl)) {
      try {
        database = await loadRemoteData(CONFIG.appsScriptUrl);
        setStatus("planilha online", "is-live");
      } catch (error) {
        console.warn("Usando a cópia local da base:", error.message);
        database = LOCAL_DATA;
        setStatus("cópia local da planilha", "is-local");
      }
    } else {
      database = LOCAL_DATA;
      setStatus("cópia local da planilha", "is-local");
    }

    if (!Array.isArray(database.products) || !Array.isArray(database.rules)) {
      database = LOCAL_DATA;
      setStatus("cópia local da planilha", "is-local");
    }
    productIndex = new Map(database.products.map((product) => [product.code, product]));
    populateSelect(productA);
    populateSelect(productB);
    updateProductCard(productA, cardA);
    updateProductCard(productB, cardB);
    updateResult();
  }

  function populateSelect(select) {
    const products = [...database.products].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    select.innerHTML = '<option value="">Selecione na lista</option>' + products.map((product) => (
      `<option value="${escapeHTML(product.code)}">${escapeHTML(product.name)}</option>`
    )).join("");
  }

  function productFacts(product) {
    const ph = product.phMin && product.phMax
      ? `${product.phMin} a ${product.phMax}`
      : (product.phMin || product.phMax || "Não informado");
    const active = product.activeName || "Não informado na base";
    const sourceUrl = safeExternalUrl(product.sourceUrl);
    const summary = product.summary || "Consulte as informações e os cuidados no rótulo do produto.";
    const image = PRODUCT_IMAGES[product.code] || product.image || "assets/cleaner.jpg";
    const source = sourceUrl
      ? `<a class="product-source" href="${escapeHTML(sourceUrl)}" target="_blank" rel="noopener">Ver fonte do cadastro <span aria-hidden="true">↗</span></a>`
      : "";

    return `
      <div class="product-photo-wrap"><img class="product-photo" src="${escapeHTML(image)}" alt="Imagem ilustrativa: ${escapeHTML(product.name)}" loading="lazy"></div>
      <div class="product-info">
        <span class="product-category">${escapeHTML(product.category || "Produto de limpeza")}</span>
        <h4>${escapeHTML(product.name)}</h4>
        <p class="product-active"><strong>Ativo principal</strong><br>${escapeHTML(active)}${product.concentration ? ` · ${escapeHTML(product.concentration)}` : ""}</p>
        <dl class="product-facts">
          <div><dt>Função</dt><dd>${escapeHTML(product.function || "Não informada")}</dd></div>
          <div><dt>Classe</dt><dd>${escapeHTML(product.className || "Não informada")}</dd></div>
          <div><dt>Perigo</dt><dd>${escapeHTML(product.hazard || "Verifique o rótulo")}</dd></div>
          <div><dt>pH informado</dt><dd>${escapeHTML(ph)}</dd></div>
          <div><dt>Exposição</dt><dd>Inalação: ${escapeHTML(product.inhalationRisk || "não informado")} · ingestão: ${escapeHTML(product.ingestionRisk || "não informado")} · pele/olhos: ${escapeHTML(product.skinEyesRisk || "não informado")}</dd></div>
        </dl>
        ${productRiskIcons(product)}
        <p class="product-active product-summary">${escapeHTML(summary)}</p>
        ${product.labelUse ? `<details class="label-instructions"><summary>Cuidados no rótulo</summary><p>${escapeHTML(product.labelUse)}</p></details>` : ""}
        ${source}
      </div>`;
  }

  function updateProductCard(select, card) {
    const product = productIndex.get(select.value);
    if (!product) {
      card.className = "product-card product-card-empty";
      card.innerHTML = '<div class="empty-photo"><span aria-hidden="true">＋</span></div><p>As informações do produto aparecem aqui.</p>';
      return;
    }
    card.className = "product-card product-card-filled";
    card.innerHTML = productFacts(product);
    const image = card.querySelector(".product-photo");
    image.addEventListener("error", () => { image.src = "assets/cleaner.jpg"; }, { once: true });
  }

  function productClasses(product) {
    return [product.classCode, product.secondaryClassCode].filter(Boolean);
  }

  function findRules(first, second) {
    const firstClasses = productClasses(first);
    const secondClasses = productClasses(second);
    return database.rules.filter((rule) => firstClasses.some((classA) => secondClasses.some((classB) => (
      (rule.classA === classA && rule.classB === classB) ||
      (rule.classA === classB && rule.classB === classA)
    ))));
  }

  function severityFor(rule) {
    return String(rule.severity || "").trim().toLocaleLowerCase("pt-BR");
  }

  function ruleSourceLinks(rule, first, second) {
    const links = [];
    const classes = new Set([rule.classA, rule.classB, ...productClasses(first), ...productClasses(second)]);
    if (classes.has("C01")) links.push(references.chlorine);
    links.push(references.general, references.anvisa);
    for (const product of [first, second]) {
      const url = safeExternalUrl(product.sourceUrl);
      if (url) links.push({ label: `FDS / fonte · ${product.name}`, url });
    }
    const seen = new Set();
    return links.filter((link) => {
      if (seen.has(link.url)) return false;
      seen.add(link.url);
      return true;
    });
  }

  function renderLinks(links) {
    return `<div class="result-links">${links.map((link) => (
      `<a href="${escapeHTML(link.url)}" target="_blank" rel="noopener">${escapeHTML(link.label)} ↗</a>`
    )).join("")}</div>`;
  }

  function renderResult() {
    const first = productIndex.get(productA.value);
    const second = productIndex.get(productB.value);

    if (!first || !second) {
      result.className = "result-panel result-empty";
      result.innerHTML = '<div class="result-empty-icon" aria-hidden="true">↳</div><div><p class="result-kicker">resultado da consulta</p><h3 id="result-title">Selecione dois produtos para começar</h3><p>A comparação é informativa. Não faça misturas para testar o resultado.</p></div>';
      return;
    }

    if (first.code === second.code) {
      result.className = "result-panel same-product";
      result.innerHTML = '<div class="result-icon" aria-hidden="true"><span class="round-crop status-avatar"><img class="status-icon-img" src="assets/warning-yellow.jpg" alt=""></span></div><div><span class="severity-label">mesmo produto</span><h3 id="result-title">Selecione dois produtos diferentes</h3><p>Esta consulta compara produtos distintos. Para este item, siga as instruções do rótulo e use-o sozinho.</p></div>';
      return;
    }

    const matchingRules = findRules(first, second).sort((a, b) => (
      (severityRank[severityFor(b)] || 0) - (severityRank[severityFor(a)] || 0)
    ));

    if (matchingRules.length === 0) {
      result.className = "result-panel no-match";
      result.innerHTML = `
        <div class="result-icon" aria-hidden="true"><span class="round-crop status-avatar"><img class="status-icon-img" src="assets/warning-yellow.jpg" alt=""></span></div>
        <div>
          <span class="severity-label">sem regra cadastrada</span>
          <h3 id="result-title">A base do projeto não encontrou uma regra para este par.</h3>
          <p class="result-lead">Isso não confirma que a combinação seja segura. As formulações podem variar entre marcas; não misture os produtos.</p>
          <p>Use cada produto separadamente, conforme o rótulo, e consulte a FDS do fabricante quando precisar de mais detalhes.</p>
          ${renderLinks([references.general, references.anvisa])}
        </div>`;
      return;
    }

    const rule = matchingRules[0];
    const severity = severityFor(rule);
    const isHigh = severity === "alta" || severity === "elevado";
    const className = isHigh ? "has-rule" : "has-rule severity-medium";
    const equation = rule.equation && !/(confirmar|a confirmar|a definir)/i.test(rule.equation)
      ? `<div class="reaction-equation" aria-label="Equação ou representação química">${escapeHTML(rule.equation)}</div>`
      : "";
    const riskLabel = matchingRules.length > 1
      ? ` · ${matchingRules.length} regras relacionadas na base`
      : "";
    const links = ruleSourceLinks(rule, first, second);
    const statusLabel = isHigh ? "alta atenção" : "mistura a evitar";
    const recordedSeverity = rule.severity ? ` Gravidade cadastrada: ${rule.severity}.` : "";

    result.className = `result-panel ${className}`;
    result.innerHTML = `
        <div class="result-icon" aria-hidden="true"><span class="round-crop status-avatar"><img class="status-icon-img" src="assets/warning-red.jpg" alt=""></span></div>
      <div>
        <span class="severity-label">${escapeHTML(statusLabel)}</span>
        <h3 id="result-title">A combinação deve ser evitada.</h3>
        <p class="result-lead">${escapeHTML(first.name)} + ${escapeHTML(second.name)}: ${escapeHTML(rule.resultType || "incompatibilidade registrada")}.</p>
        <div class="result-details">
          <div class="result-detail"><strong>O que pode se formar</strong><p>${escapeHTML(rule.formed || "A base registra uma incompatibilidade entre as classes químicas.")}</p></div>
          <div class="result-detail"><strong>Riscos descritos</strong><p>${escapeHTML(rule.healthRisks || "Consulte a FDS e as orientações oficiais de segurança.")}</p>${healthIcons(rule)}</div>
        </div>
        ${equation}
        ${renderLinks(links)}
        <p class="result-caution">Registro ${escapeHTML(rule.code || "da base do projeto")}.${escapeHTML(recordedSeverity)}${riskLabel}. Gravidade e reações são resumos educativos; consulte os rótulos e as FDS dos produtos específicos.</p>
      </div>`;
  }

  function updateResult() {
    renderResult();
  }

  productA.addEventListener("change", () => {
    updateProductCard(productA, cardA);
    updateResult();
  });
  productB.addEventListener("change", () => {
    updateProductCard(productB, cardB);
    updateResult();
  });

  initialize();
})();
