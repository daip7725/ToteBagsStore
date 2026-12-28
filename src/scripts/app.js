/* ToteBags — lógica de la tienda: catálogo, diseñador, carrito y WhatsApp. */
import CONFIG from "../data/config.js";
import * as DATA from "../data/catalog.js";

(function () {
  var COLORS = DATA.colors;
  var SIZES = DATA.sizes;
  var COLLECTIONS = DATA.collections;
  var PRODUCTS = DATA.products;
  var DEFAULT_SIZE = DATA.defaultSize || "mediana";
  var STORAGE_KEY = CONFIG.storageKey || "totebags.cart.v1";
  var MAX_UPLOAD = CONFIG.maxUploadBytes || 5 * 1024 * 1024;
  var ACCEPTED = CONFIG.acceptedTypes || ["image/png", "image/jpeg", "image/webp"];
  var MAX_QTY = 99;
  var REVERSE_PRICE = Math.max(0, Number(DATA.reversePrice) || 0);
  var DESIGN_MIN_SCALE = 0.3;
  var DESIGN_MAX_SCALE = 1;
  var DESIGN_DEFAULT_SCALE = 0.72;
  var PRINT_AREA = { x: 100, y: 206, size: 200 };

  /* ---------- Utilidades ---------- */
  function $(selector, root) { return (root || document).querySelector(selector); }
  function $$(selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  var money = DATA.money;

  function findById(list, id) {
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) { return list[i]; } }
    return null;
  }
  function getColor(id) { return findById(COLORS, id); }
  function getSize(id) { return findById(SIZES, id); }
  function getProduct(id) { return findById(PRODUCTS, id); }
  function getCollection(id) { return findById(COLLECTIONS, id); }
  var bagImage = DATA.bagImage;
  var doorImage = DATA.doorImage;
  function designImage(productId) { return DATA.designImage(getProduct(productId)); }
  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
  function defaultTransform() { return { cx: 0.5, cy: 0.5, scale: DESIGN_DEFAULT_SCALE }; }
  function adjustOf(t) {
    return { scale: Math.round(t.scale * 100), x: Math.round(t.cx * 100), y: Math.round(t.cy * 100) };
  }
  function sanitizeAdjust(raw) {
    if (!raw || typeof raw !== "object") { return null; }
    var scale = Math.round(Number(raw.scale));
    var x = Math.round(Number(raw.x));
    var y = Math.round(Number(raw.y));
    if (!isFinite(scale) || !isFinite(x) || !isFinite(y)) { return null; }
    return {
      scale: clamp(scale, Math.round(DESIGN_MIN_SCALE * 100), Math.round(DESIGN_MAX_SCALE * 100)),
      x: clamp(x, 0, 100),
      y: clamp(y, 0, 100)
    };
  }

  // Composición visual reutilizable: fondo de puerta según la colección, bolso
  // neutro recortado, capa de tinte enmascarada y estampado del producto encima.
  function bagVisualHTML(product, color, options) {
    options = options || {};
    var classes = "tote-visual" + (options.className ? " " + options.className : "");
    var loading = options.lazy ? ' loading="lazy"' : "";
    var label = options.label
      ? ' role="img" aria-label="' + esc(options.label) + '"'
      : ' aria-hidden="true"';
    return (
      '<span class="' + classes + '" style="--bag:' + esc(color.hex) + ';--tote-mask:url(\'' + bagImage(product.collection) + '\')" data-collection="' + esc(product.collection) + '"' + label + ">" +
        '<img class="tote-visual__door" src="' + esc(doorImage(product.collection)) + '" alt="" width="1200" height="1500"' + loading + ' decoding="async">' +
        '<img class="tote-visual__base" src="' + bagImage(product.collection) + '" alt="" width="1200" height="1500"' + loading + ' decoding="async">' +
        '<span class="tote-visual__tint" aria-hidden="true"></span>' +
        '<img class="tote-visual__design" src="' + designImage(product.id) + '" alt="" width="1200" height="1500"' + loading + ' decoding="async">' +
      "</span>"
    );
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function whatsappUrl(text) {
    var digits = String(CONFIG.whatsappNumber || "").replace(/\D/g, "");
    return "https://wa.me/" + digits + "?text=" + encodeURIComponent(text);
  }

  function openExternal(url) {
    var a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function announce(message) {
    var live = $("#live-region");
    if (!live) { return; }
    live.textContent = "";
    window.setTimeout(function () { live.textContent = message; }, 60);
  }

  /* ---------- Plantillas de opciones ---------- */
  function swatchHTML(name, color, checked) {
    return (
      '<label class="swatch">' +
        '<input class="sr-only" type="radio" name="' + name + '" value="' + color.id + '"' + (checked ? " checked" : "") + ">" +
        '<span class="swatch__dot" style="--swatch:' + color.hex + '" aria-hidden="true"></span>' +
        '<span class="swatch__name">' + esc(color.name) + "</span>" +
      "</label>"
    );
  }

  function sizeHTML(name, size, checked) {
    return (
      '<label class="size-option">' +
        '<input class="sr-only" type="radio" name="' + name + '" value="' + size.id + '"' + (checked ? " checked" : "") + ">" +
        '<span class="size-option__name">' + esc(size.name) + "</span>" +
        '<span class="size-option__dims">' + esc(size.dims) + "</span>" +
        '<span class="size-option__price">' + money(size.price) + "</span>" +
      "</label>"
    );
  }

  /* ======================================================================
     CATÁLOGO
     ====================================================================== */
  var grid = $("#product-grid");
  var filterButtons = $("#filter-buttons");
  var catalogCount = $("#catalog-count");
  var currentFilter = "todas";
  var preloaded = {};

  function renderCatalog() {
    var visible = 0;
    $$("[data-card]", grid).forEach(function (card) {
      card.hidden = currentFilter !== "todas" && card.getAttribute("data-card") !== currentFilter;
      if (!card.hidden) { visible++; }
    });

    catalogCount.textContent = "Mostrando " + visible + " de " + PRODUCTS.length + " diseños";
  }

  function setFilter(filterId, options) {
    options = options || {};
    var exists = filterId === "todas" || COLLECTIONS.some(function (c) { return c.id === filterId; });
    currentFilter = exists ? filterId : "todas";

    $$(".filter", filterButtons).forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-filter") === currentFilter ? "true" : "false");
    });

    renderCatalog();

    if (options.scroll) {
      goToSection("#colecciones");
    }
  }

  function goToSection(selector) {
    var section = $(selector);
    if (!section) { return; }
    section.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
    var heading = section.querySelector("h2") || section;
    heading.setAttribute("tabindex", "-1");
    window.setTimeout(function () {
      heading.focus({ preventScroll: true });
    }, prefersReducedMotion() ? 30 : 420);
  }

  function preloadProduct(product) {
    if (!product || preloaded[product.id]) { return; }
    preloaded[product.id] = true;
    var bag = new Image();
    bag.src = bagImage(product.collection);
    var door = new Image();
    door.src = doorImage(product.collection);
    var design = new Image();
    design.src = designImage(product.id);
  }

  filterButtons.addEventListener("click", function (event) {
    var btn = event.target.closest("[data-filter]");
    if (!btn) { return; }
    if (btn.getAttribute("data-filter") === currentFilter) { return; }
    setFilter(btn.getAttribute("data-filter"));
  });

  grid.addEventListener("click", function (event) {
    var hit = event.target.closest("[data-product]");
    if (hit) { openProduct(hit.getAttribute("data-product")); }
  });

  grid.addEventListener("pointerover", function (event) {
    var card = event.target.closest(".product-card");
    var hit = card && card.querySelector("[data-product]");
    if (hit) { preloadProduct(getProduct(hit.getAttribute("data-product"))); }
  });

  grid.addEventListener("focusin", function (event) {
    var hit = event.target.closest("[data-product]");
    if (hit) { preloadProduct(getProduct(hit.getAttribute("data-product"))); }
  });

  $$("[data-filter-link]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setFilter(btn.getAttribute("data-filter-link"), { scroll: true });
    });
  });

  /* ======================================================================
     FICHA DE PRODUCTO
     ====================================================================== */
  var productDialog = $("#product-dialog");
  var productForm = $("#product-form");
  var pdVisual = $("#pd-visual");
  var pdDoor = $("#pd-door");
  var pdDesign = $("#pd-design");
  var pdColors = $("#pd-colors");
  var pdSizes = $("#pd-sizes");
  var pdQtyEl = $("#pd-qty");
  var pdPriceEl = $("#pd-price");
  var pdTotalEl = $("#pd-total");
  var pdState = { product: null, color: null, size: DEFAULT_SIZE, qty: 1 };

  pdColors.innerHTML = COLORS.map(function (c) { return swatchHTML("pd-color", c, false); }).join("");
  pdSizes.innerHTML = SIZES.map(function (s) { return sizeHTML("pd-size", s, false); }).join("");

  function fillProductDialog() {
    var p = pdState.product;
    if (!p) { return; }
    var color = getColor(pdState.color);
    var size = getSize(pdState.size);
    var collection = getCollection(p.collection);

    $("#pd-collection").textContent = collection.name;
    $("#pd-title").textContent = p.name;
    $("#pd-desc").textContent = p.description;
    pdVisual.style.setProperty("--bag", color.hex);
    pdVisual.setAttribute("data-collection", p.collection);
    var bag = bagImage(p.collection);
    pdVisual.style.setProperty("--tote-mask", "url('" + bag + "')");
    if ($("#pd-base").getAttribute("src") !== bag) { $("#pd-base").setAttribute("src", bag); }
    if (pdDoor && pdDoor.getAttribute("src") !== doorImage(p.collection)) {
      pdDoor.setAttribute("src", doorImage(p.collection));
    }
    if (pdDesign.getAttribute("src") !== designImage(p.id)) {
      pdDesign.setAttribute("src", designImage(p.id));
    }
    pdVisual.setAttribute("aria-label", "ToteBag " + p.name + " en lona color " + color.name + ".");
    pdPriceEl.textContent = money(size.price);
    pdQtyEl.textContent = String(pdState.qty);
    pdTotalEl.textContent = money(size.price * pdState.qty);
    var stepUp = productForm.querySelector('[data-pd-step="1"]');
    if (stepUp) { stepUp.disabled = pdState.qty >= MAX_QTY; }
  }

  function openProduct(productId) {
    var product = getProduct(productId);
    if (!product) { return; }

    pdState = { product: product, color: product.defaultColor, size: DEFAULT_SIZE, qty: 1 };
    $$('input[name="pd-color"]', pdColors).forEach(function (r) { r.checked = r.value === pdState.color; });
    $$('input[name="pd-size"]', pdSizes).forEach(function (r) { r.checked = r.value === pdState.size; });

    preloadProduct(product);
    fillProductDialog();
    productDialog.scrollTop = 0;
    var info = $(".product-modal__info", productDialog);
    if (info) { info.scrollTop = 0; }
    if (!productDialog.open) { productDialog.showModal(); }
  }

  productForm.addEventListener("change", function (event) {
    var target = event.target;
    if (target.name === "pd-color") {
      pdState.color = target.value;
      fillProductDialog();
    } else if (target.name === "pd-size") {
      pdState.size = target.value;
      fillProductDialog();
    }
  });

  productForm.addEventListener("click", function (event) {
    var step = event.target.closest("[data-pd-step]");
    if (!step) { return; }
    var delta = parseInt(step.getAttribute("data-pd-step"), 10) || 0;
    pdState.qty = Math.max(1, Math.min(MAX_QTY, pdState.qty + delta));
    fillProductDialog();
  });

  productForm.addEventListener("submit", function (event) {
    event.preventDefault();
    var p = pdState.product;
    if (!p) { return; }
    var color = getColor(pdState.color);
    var size = getSize(pdState.size);

    addToCart({
      type: "catalog",
      productId: p.id,
      name: p.name,
      collection: getCollection(p.collection).name,
      colorId: color.id,
      colorLabel: color.name,
      sizeId: size.id,
      sizeLabel: size.name,
      unitPrice: size.price,
      qty: pdState.qty
    });
  });

  /* ======================================================================
     DISEÑADOR
     ====================================================================== */
  var designerForm = $("#designer-form");
  var designerColors = $("#designer-colors");
  var designerSizes = $("#designer-sizes");
  var designerPreview = $("#preview-bag");
  var designerArt = $("#preview-art");
  var previewLayer = $("#preview-layer");
  var previewImage = $("#preview-image");
  var previewFrame = $("#preview-frame");
  var previewResize = $("#preview-resize");
  var previewEmpty = $("#preview-empty");
  var previewSizeLabel = $("#preview-size-label");
  var stageBadge = $("#stage-badge");
  var stageTabs = $("#stage-tabs");
  var adjustPanel = $("#designer-adjust");
  var adjustTitle = $("#adjust-title");
  var designScaleInput = $("#design-scale");
  var designScaleValue = $("#design-scale-value");
  var designReset = $("#design-reset");
  var designerSummary = $("#designer-summary");
  var designerPrice = $("#designer-price");
  var designerPriceNote = $("#designer-price-note");
  var dropzone = $("#dropzone");
  var fileInput = $("#design-file");
  var fileCard = $("#file-card");
  var fileThumb = $("#file-thumb");
  var fileName = $("#file-name");
  var fileMeta = $("#file-meta");
  var fileChange = $("#file-change");
  var fileRemove = $("#file-remove");
  var uploadError = $("#upload-error");
  var backToggle = $("#designer-back-toggle");
  var reverseCostCopy = $("#reverse-cost-copy");
  var reverseHint = $("#reverse-hint");
  var reverseDetail = $("#reverse-detail");
  var backThumb = $("#back-thumb");
  var backName = $("#back-name");
  var backMeta = $("#back-meta");
  var backChange = $("#back-change");
  var backReset = $("#back-reset");
  var backFileInput = $("#back-file");
  var backUploadError = $("#back-upload-error");

  var dState = {
    color: "lino",
    size: DEFAULT_SIZE,
    design: null,
    back: null,
    side: "front",
    transforms: { front: defaultTransform(), back: defaultTransform() }
  };

  designerColors.innerHTML = COLORS.map(function (c) { return swatchHTML("designer-color", c, c.id === dState.color); }).join("");
  designerSizes.innerHTML = SIZES.map(function (s) { return sizeHTML("designer-size", s, s.id === dState.size); }).join("");

  function activeSide() {
    return dState.side === "back" && dState.back ? "back" : "front";
  }

  function sideDesign(side) {
    if (side === "back") {
      if (!dState.back) { return null; }
      return dState.back.shared ? dState.design : dState.back.design;
    }
    return dState.design;
  }

  function activeDesign() { return sideDesign(activeSide()); }
  function activeTransform() { return dState.transforms[activeSide()]; }

  function showUploadError(message, target) {
    var el = target === "back" ? backUploadError : uploadError;
    if (!el) { return; }
    el.textContent = message;
    el.hidden = false;
  }

  function clearUploadError(target) {
    var el = target === "back" ? backUploadError : uploadError;
    if (!el) { return; }
    el.textContent = "";
    el.hidden = true;
  }

  function formatBytes(bytes) {
    if (bytes >= 1024 * 1024) { return (bytes / (1024 * 1024)).toFixed(1).replace(".", ",") + " MB"; }
    return Math.max(1, Math.round(bytes / 1024)) + " KB";
  }

  function formatMegabytes(bytes) {
    var mb = Math.round((bytes / (1024 * 1024)) * 10) / 10;
    return String(mb).replace(".", ",") + " MB";
  }

  function acceptedLabels() {
    var names = { "image/png": "PNG", "image/jpeg": "JPG", "image/webp": "WEBP" };
    return ACCEPTED.map(function (type) {
      return names[type] || String(type).replace(/^image\//, "").toUpperCase();
    });
  }

  function listJoin(items) {
    if (items.length <= 1) { return items.join(""); }
    if (items.length === 2) { return items[0] + " o " + items[1]; }
    return items.slice(0, -1).join(", ") + " o " + items[items.length - 1];
  }

  // Mantiene los textos de carga y el costo del reverso sincronizados con la configuración.
  (function syncUploadCopy() {
    var formats = acceptedLabels();
    var limit = formatMegabytes(MAX_UPLOAD);
    var hint = $("#upload-hint");
    var limitCopy = $("#upload-limit-copy");
    if (hint) { hint.textContent = listJoin(formats) + " · máx. " + limit; }
    if (limitCopy) { limitCopy.textContent = listJoin(formats) + ", hasta " + limit; }
    fileInput.setAttribute("accept", ACCEPTED.join(","));
    backFileInput.setAttribute("accept", ACCEPTED.join(","));
    if (reverseCostCopy) { reverseCostCopy.textContent = "+ " + money(REVERSE_PRICE) + " por bolso"; }
  })();

  /* ---------- Geometría del diseño sobre el área de estampado ---------- */
  function fitBox(design, scale) {
    var box = PRINT_AREA.size * scale;
    var aspect = design.width / design.height;
    if (aspect >= 1) { return { w: box, h: box / aspect }; }
    return { w: box * aspect, h: box };
  }

  function clampTransform(design, t) {
    t.scale = clamp(t.scale, DESIGN_MIN_SCALE, DESIGN_MAX_SCALE);
    var box = fitBox(design, t.scale);
    var halfW = box.w / 2 / PRINT_AREA.size;
    var halfH = box.h / 2 / PRINT_AREA.size;
    t.cx = clamp(t.cx, halfW, 1 - halfW);
    t.cy = clamp(t.cy, halfH, 1 - halfH);
    return {
      x: PRINT_AREA.x + t.cx * PRINT_AREA.size - box.w / 2,
      y: PRINT_AREA.y + t.cy * PRINT_AREA.size - box.h / 2,
      w: box.w,
      h: box.h
    };
  }

  function transformSummary() {
    var side = activeSide();
    var t = dState.transforms[side];
    return "Diseño del " + (side === "back" ? "reverso" : "frente") + ": tamaño " +
      Math.round(t.scale * 100) + " %, posición horizontal " + Math.round(t.cx * 100) +
      " %, vertical " + Math.round(t.cy * 100) + " %.";
  }

  function renderPreviewGeometry() {
    var side = activeSide();
    var design = sideDesign(side);
    if (!design) {
      previewLayer.setAttribute("visibility", "hidden");
      previewLayer.setAttribute("tabindex", "-1");
      previewEmpty.style.display = "";
      adjustPanel.hidden = true;
      designerPreview.classList.remove("has-design");
      return;
    }

    var t = dState.transforms[side];
    var rect = clampTransform(design, t);
    [previewImage, previewFrame].forEach(function (el) {
      el.setAttribute("x", rect.x.toFixed(2));
      el.setAttribute("y", rect.y.toFixed(2));
      el.setAttribute("width", rect.w.toFixed(2));
      el.setAttribute("height", rect.h.toFixed(2));
    });
    previewResize.setAttribute("transform", "translate(" + (rect.x + rect.w).toFixed(2) + " " + (rect.y + rect.h).toFixed(2) + ")");

    previewLayer.setAttribute("visibility", "visible");
    previewLayer.setAttribute("tabindex", "0");
    previewEmpty.style.display = "none";
    designerPreview.classList.add("has-design");

    adjustPanel.hidden = false;
    adjustTitle.textContent = "Ajusta el diseño del " + (side === "back" ? "reverso" : "frente");
    var pct = Math.round(t.scale * 100);
    designScaleInput.value = String(pct);
    designScaleValue.textContent = pct + " %";
    previewLayer.setAttribute("aria-label",
      "Diseño del " + (side === "back" ? "reverso" : "frente") + ": " + design.name +
      ". Arrastra para moverlo. Con teclado, usa las flechas para mover y más o menos para cambiar el tamaño.");
  }

  function renderDesigner() {
    var color = getColor(dState.color);
    var size = getSize(dState.size);
    var side = activeSide();
    var design = sideDesign(side);
    var hasBack = !!(dState.back && sideDesign("back"));

    designerPreview.style.setProperty("--bag", color.hex);
    designerPreview.style.setProperty("--bag-shade", color.shade);
    designerPreview.setAttribute("data-size", size.id);

    if (design) {
      if (previewImage.getAttribute("href") !== design.previewUrl) {
        previewImage.setAttribute("href", design.previewUrl);
      }
    } else {
      previewImage.removeAttribute("href");
    }
    renderPreviewGeometry();

    stageBadge.textContent = side === "back" ? "Vista previa · Reverso" : "Vista previa";
    stageBadge.hidden = hasBack;
    stageTabs.hidden = !hasBack;
    $$(".stage-tab", stageTabs).forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-side") === side ? "true" : "false");
    });

    var total = size.price + (hasBack ? REVERSE_PRICE : 0);
    previewSizeLabel.textContent = size.name + " · " + size.dims;
    designerSummary.textContent = size.name + " · " + color.name + (hasBack ? " · Reverso" : "");
    designerPrice.textContent = money(total);
    if (hasBack) {
      designerPriceNote.textContent = "Incluye reverso: + " + money(REVERSE_PRICE);
      designerPriceNote.hidden = false;
    } else {
      designerPriceNote.textContent = "";
      designerPriceNote.hidden = true;
    }

    designerArt.setAttribute(
      "aria-label",
      "Vista previa del bolso: lona color " + color.name + ", talla " + size.name + ", " +
        (side === "back" ? "vista del reverso" : "vista del frente") +
        (design ? ", con tu diseño " + design.name : ", sin diseño") +
        (hasBack ? ", estampado al reverso activado" : "") + "."
    );
  }

  /* ---------- Tarjetas de archivo del frente y del reverso ---------- */
  function renderFileCard() {
    var design = dState.design;
    if (!design) {
      fileCard.hidden = true;
      dropzone.hidden = false;
      return;
    }
    fileThumb.src = design.previewUrl;
    fileThumb.alt = "Miniatura de " + design.name;
    fileName.textContent = design.name;
    fileMeta.textContent = design.width + " × " + design.height + " px · " + formatBytes(design.size);
    fileCard.hidden = false;
    dropzone.hidden = true;
  }

  function renderBackCard() {
    var hasBack = !!(dState.back && sideDesign("back"));
    backToggle.checked = hasBack;
    backToggle.disabled = !dState.design && !hasBack;
    reverseHint.hidden = !backToggle.disabled;
    backToggle.setAttribute("aria-describedby",
      backToggle.disabled ? "reverse-cost-copy reverse-hint" : "reverse-cost-copy");
    reverseDetail.hidden = !hasBack;
    if (!hasBack) { return; }
    var design = sideDesign("back");
    backThumb.src = design.previewUrl;
    backThumb.alt = dState.back.shared ? "Miniatura del diseño del frente" : "Miniatura de " + design.name;
    if (dState.back.shared) {
      backName.textContent = "Mismo diseño del frente";
      backMeta.textContent = "Archivo del frente · ajuste independiente";
    } else {
      backName.textContent = design.name;
      backMeta.textContent = design.width + " × " + design.height + " px · " + formatBytes(design.size);
    }
    backChange.textContent = dState.back.shared ? "Subir otro diseño" : "Cambiar archivo";
    backReset.hidden = dState.back.shared || !dState.design;
  }

  function refreshDesignerUI() {
    renderFileCard();
    renderBackCard();
    renderDesigner();
  }

  function revokeBackUrl() {
    if (dState.back && !dState.back.shared && dState.back.design && dState.back.design.previewUrl) {
      URL.revokeObjectURL(dState.back.design.previewUrl);
    }
  }

  function removeBack() {
    revokeBackUrl();
    dState.back = null;
    dState.transforms.back = defaultTransform();
    clearUploadError("back");
    if (dState.side === "back") { dState.side = "front"; }
  }

  function loadDesignFile(file, target, onReady) {
    clearUploadError(target);
    if (!file) { return; }

    if (ACCEPTED.indexOf(file.type) === -1) {
      showUploadError("Formato no compatible. Usa una imagen " + listJoin(acceptedLabels()) + ".", target);
      return;
    }
    if (file.size > MAX_UPLOAD) {
      showUploadError("El archivo supera los " + formatMegabytes(MAX_UPLOAD) + ". Elige una versión más liviana.", target);
      return;
    }

    var previewUrl = URL.createObjectURL(file);
    var img = new Image();

    img.onload = function () {
      if (!img.naturalWidth || !img.naturalHeight) {
        URL.revokeObjectURL(previewUrl);
        showUploadError("No pudimos leer la imagen. Prueba con otro archivo.", target);
        return;
      }
      onReady({
        name: file.name,
        size: file.size,
        width: img.naturalWidth,
        height: img.naturalHeight,
        previewUrl: previewUrl,
        image: img
      });
    };
    img.onerror = function () {
      URL.revokeObjectURL(previewUrl);
      showUploadError("No pudimos leer la imagen. Prueba con otro archivo.", target);
    };
    img.src = previewUrl;
  }

  function handleFrontFile(file) {
    loadDesignFile(file, "front", function (design) {
      if (dState.design && dState.design.previewUrl) {
        URL.revokeObjectURL(dState.design.previewUrl);
      }
      dState.design = design;
      dState.transforms.front = defaultTransform();
      dState.side = "front";
      clearUploadError("front");
      refreshDesignerUI();
      announce("Diseño cargado: " + design.name +
        (dState.back && dState.back.shared ? ". El reverso usa el mismo diseño." : "."));
    });
  }

  function handleBackFile(file) {
    if (!dState.design && !dState.back) {
      showUploadError("Sube primero tu diseño del frente para añadir el reverso.", "back");
      return;
    }
    loadDesignFile(file, "back", function (design) {
      if (!dState.back) {
        dState.back = { shared: true, design: null };
      }
      revokeBackUrl();
      dState.back = { shared: false, design: design };
      dState.transforms.back = defaultTransform();
      dState.side = "back";
      clearUploadError("back");
      refreshDesignerUI();
      announce("Diseño del reverso cargado: " + design.name + ".");
    });
  }

  function handleFrontRemove() {
    if (!dState.design) { return; }
    URL.revokeObjectURL(dState.design.previewUrl);
    dState.design = null;
    dState.transforms.front = defaultTransform();
    clearUploadError("front");

    var removedSharedBack = !!(dState.back && dState.back.shared);
    if (removedSharedBack) {
      dState.back = null;
      dState.transforms.back = defaultTransform();
      clearUploadError("back");
    }
    dState.side = dState.back ? "back" : "front";
    refreshDesignerUI();
    dropzone.focus();
    announce(removedSharedBack
      ? "Diseño quitado. También se quitó el reverso."
      : (dState.back ? "Diseño del frente quitado. El reverso se conserva." : "Diseño quitado."));
  }

  /* ---------- Miniatura compuesta para el carrito ---------- */
  function makeCustomThumb(design, color, transform) {
    var canvas = document.createElement("canvas");
    canvas.width = 360;
    canvas.height = 450;
    var ctx = canvas.getContext("2d");
    if (!ctx) { return ""; }

    // Lona teñida con dobladillo
    ctx.fillStyle = color.hex;
    ctx.fillRect(0, 0, 360, 450);
    ctx.fillStyle = color.shade;
    ctx.fillRect(0, 0, 360, 22);
    ctx.fillStyle = "rgba(20,20,19,0.16)";
    ctx.fillRect(0, 22, 360, 2);
    ctx.fillStyle = color.shade;
    ctx.globalAlpha = 0.44;
    ctx.fillRect(0, 428, 360, 22);
    ctx.globalAlpha = 1;

    // El diseño se multiplica sobre la lona con la misma posición y tamaño de la vista previa.
    var areaSize = 280;
    var originX = 40;
    var originY = 85;
    var box = areaSize * transform.scale;
    var aspect = design.width / design.height;
    var w = aspect >= 1 ? box : box * aspect;
    var h = aspect >= 1 ? box / aspect : box;
    var cx = originX + transform.cx * areaSize;
    var cy = originY + transform.cy * areaSize;
    ctx.globalCompositeOperation = "multiply";
    ctx.drawImage(design.image, cx - w / 2, cy - h / 2, w, h);
    ctx.globalCompositeOperation = "source-over";
    return canvas.toDataURL("image/jpeg", 0.82);
  }

  /* ---------- Carga de archivos ---------- */
  dropzone.addEventListener("click", function () { fileInput.click(); });
  fileChange.addEventListener("click", function () { fileInput.click(); });

  fileInput.addEventListener("change", function () {
    var file = fileInput.files && fileInput.files[0];
    fileInput.value = "";
    if (file) { handleFrontFile(file); }
  });

  ["dragenter", "dragover"].forEach(function (type) {
    dropzone.addEventListener(type, function (event) {
      event.preventDefault();
      dropzone.classList.add("is-dragover");
    });
  });
  ["dragleave", "dragend"].forEach(function (type) {
    dropzone.addEventListener(type, function () { dropzone.classList.remove("is-dragover"); });
  });
  dropzone.addEventListener("drop", function (event) {
    event.preventDefault();
    dropzone.classList.remove("is-dragover");
    var file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (file) { handleFrontFile(file); }
  });

  fileRemove.addEventListener("click", function () {
    handleFrontRemove();
    fileInput.value = "";
  });

  backChange.addEventListener("click", function () { backFileInput.click(); });
  backFileInput.addEventListener("change", function () {
    var file = backFileInput.files && backFileInput.files[0];
    backFileInput.value = "";
    if (file) { handleBackFile(file); }
  });

  backReset.addEventListener("click", function () {
    if (!dState.back || dState.back.shared || !dState.design) { return; }
    URL.revokeObjectURL(dState.back.design.previewUrl);
    dState.back = { shared: true, design: null };
    dState.transforms.back = defaultTransform();
    clearUploadError("back");
    dState.side = "back";
    refreshDesignerUI();
    backChange.focus();
    announce("El reverso ahora usa el mismo diseño del frente.");
  });

  backToggle.addEventListener("change", function () {
    if (backToggle.checked) {
      if (!dState.design) {
        backToggle.checked = false;
        showUploadError("Sube primero tu diseño del frente para añadir el reverso.");
        dropzone.focus();
        return;
      }
      if (!dState.back) {
        dState.back = { shared: true, design: null };
        dState.transforms.back = defaultTransform();
        clearUploadError("back");
      }
      dState.side = "back";
      refreshDesignerUI();
      announce("Estampado al reverso activado: + " + money(REVERSE_PRICE) + ". Puedes ajustar su tamaño y posición en la vista previa.");
    } else {
      removeBack();
      refreshDesignerUI();
      announce("Estampado al reverso quitado.");
    }
  });

  /* ---------- Lado activo y ajustes de tamaño / posición ---------- */
  stageTabs.addEventListener("click", function (event) {
    var btn = event.target.closest("[data-side]");
    if (!btn) { return; }
    var side = btn.getAttribute("data-side");
    if (side === "back" && !dState.back) { return; }
    if (dState.side === side) { return; }
    dState.side = side;
    renderDesigner();
    announce(side === "back" ? "Vista del reverso." : "Vista del frente.");
  });

  designerColors.addEventListener("change", function (event) {
    if (event.target.name !== "designer-color") { return; }
    dState.color = event.target.value;
    renderDesigner();
  });

  designerSizes.addEventListener("change", function (event) {
    if (event.target.name !== "designer-size") { return; }
    dState.size = event.target.value;
    renderDesigner();
  });

  designScaleInput.addEventListener("input", function () {
    if (!activeDesign()) { return; }
    activeTransform().scale = clamp(Number(designScaleInput.value) / 100, DESIGN_MIN_SCALE, DESIGN_MAX_SCALE);
    renderPreviewGeometry();
  });

  designScaleInput.addEventListener("change", function () {
    if (activeDesign()) { announce(transformSummary()); }
  });

  designReset.addEventListener("click", function () {
    if (!activeDesign()) { return; }
    dState.transforms[activeSide()] = defaultTransform();
    renderPreviewGeometry();
    announce(transformSummary());
  });

  /* ---------- Arrastrar para mover y tirador para escalar ---------- */
  var dragState = null;

  function clientToSvg(clientX, clientY) {
    var rect = designerArt.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * 400,
      y: ((clientY - rect.top) / rect.height) * 500
    };
  }

  function onDragMove(event) {
    if (!dragState || event.pointerId !== dragState.pointerId) { return; }
    if (!activeDesign()) { return; }
    var t = activeTransform();
    if (dragState.mode === "resize") {
      var p = clientToSvg(event.clientX, event.clientY);
      var dist = Math.hypot(p.x - dragState.centerX, p.y - dragState.centerY);
      t.scale = clamp(dragState.startScale * (dist / dragState.startDist), DESIGN_MIN_SCALE, DESIGN_MAX_SCALE);
    } else {
      var rect = designerArt.getBoundingClientRect();
      var dx = ((event.clientX - dragState.startX) / rect.width) * 400;
      var dy = ((event.clientY - dragState.startY) / rect.height) * 500;
      t.cx = dragState.startCx + dx / PRINT_AREA.size;
      t.cy = dragState.startCy + dy / PRINT_AREA.size;
    }
    dragState.moved = true;
    renderPreviewGeometry();
    event.preventDefault();
  }

  function finishDrag(shouldAnnounce) {
    if (!dragState) { return; }
    var moved = dragState.moved;
    dragState = null;
    window.removeEventListener("pointermove", onDragMove);
    window.removeEventListener("pointerup", onDragEnd);
    window.removeEventListener("pointercancel", onDragCancel);
    designerPreview.classList.remove("is-dragging");
    if (shouldAnnounce && moved) { announce(transformSummary()); }
  }

  function onDragEnd(event) {
    if (!dragState || (event && event.pointerId !== undefined && event.pointerId !== dragState.pointerId)) { return; }
    finishDrag(true);
  }

  function onDragCancel(event) {
    if (!dragState || (event && event.pointerId !== undefined && event.pointerId !== dragState.pointerId)) { return; }
    finishDrag(false);
  }

  designerArt.addEventListener("pointerdown", function (event) {
    if (event.pointerType === "mouse" && event.button !== 0) { return; }
    if (!activeDesign()) { return; }
    var resizeHit = event.target.closest && event.target.closest("#preview-resize");
    var layerHit = event.target.closest && event.target.closest("#preview-layer");
    if (!resizeHit && !layerHit) { return; }

    event.preventDefault();
    var t = activeTransform();
    var p = clientToSvg(event.clientX, event.clientY);
    var centerX = PRINT_AREA.x + t.cx * PRINT_AREA.size;
    var centerY = PRINT_AREA.y + t.cy * PRINT_AREA.size;
    dragState = {
      pointerId: event.pointerId,
      mode: resizeHit ? "resize" : "move",
      startX: event.clientX,
      startY: event.clientY,
      startCx: t.cx,
      startCy: t.cy,
      startScale: t.scale,
      centerX: centerX,
      centerY: centerY,
      startDist: Math.max(1, Math.hypot(p.x - centerX, p.y - centerY)),
      moved: false
    };
    designerPreview.classList.add("is-dragging");
    try { previewLayer.focus({ preventScroll: true }); } catch (err) { previewLayer.focus(); }
    window.addEventListener("pointermove", onDragMove, { passive: false });
    window.addEventListener("pointerup", onDragEnd);
    window.addEventListener("pointercancel", onDragCancel);
  });

  /* ---------- Teclado sobre el diseño: flechas, + / −, Home ---------- */
  var PREVIEW_KEYS = {
    ArrowLeft: true, ArrowRight: true, ArrowUp: true, ArrowDown: true,
    "+": true, "=": true, Add: true, "-": true, "_": true, Subtract: true, Home: true
  };

  previewLayer.addEventListener("keydown", function (event) {
    if (!activeDesign()) { return; }
    if (event.altKey || event.ctrlKey || event.metaKey) { return; }
    var t = activeTransform();
    var step = event.shiftKey ? 0.08 : 0.02;
    var handled = true;
    switch (event.key) {
      case "ArrowLeft": t.cx -= step; break;
      case "ArrowRight": t.cx += step; break;
      case "ArrowUp": t.cy -= step; break;
      case "ArrowDown": t.cy += step; break;
      case "+": case "=": case "Add": t.scale += 0.05; break;
      case "-": case "_": case "Subtract": t.scale -= 0.05; break;
      case "Home": dState.transforms[activeSide()] = defaultTransform(); break;
      default: handled = false;
    }
    if (!handled) { return; }
    event.preventDefault();
    renderPreviewGeometry();
  });

  previewLayer.addEventListener("keyup", function (event) {
    if (PREVIEW_KEYS[event.key] && activeDesign()) { announce(transformSummary()); }
  });

  /* ---------- Añadir al carrito ---------- */
  designerForm.addEventListener("submit", function (event) {
    event.preventDefault();
    if (!dState.design) {
      if (activeSide() !== "front") {
        dState.side = "front";
        renderDesigner();
      }
      showUploadError("Sube tu diseño para continuar.", "front");
      dropzone.focus();
      return;
    }
    clearUploadError("front");

    var color = getColor(dState.color);
    var size = getSize(dState.size);
    var backDesign = sideDesign("back");
    var hasBack = !!(dState.back && backDesign);
    var thumb = "";
    var thumbBack = "";
    try { thumb = makeCustomThumb(dState.design, color, dState.transforms.front); } catch (err) { thumb = ""; }
    if (hasBack) {
      try { thumbBack = makeCustomThumb(backDesign, color, dState.transforms.back); } catch (err) { thumbBack = ""; }
    }

    addToCart({
      type: "custom",
      key: "custom-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
      name: "ToteBag personalizada",
      designName: dState.design.name,
      colorId: color.id,
      colorLabel: color.name,
      sizeId: size.id,
      sizeLabel: size.name,
      unitPrice: size.price + (hasBack ? REVERSE_PRICE : 0),
      qty: 1,
      thumb: thumb,
      thumbBack: thumbBack,
      reverse: hasBack,
      reverseShared: hasBack ? dState.back.shared : false,
      reverseDesignName: hasBack && !dState.back.shared ? backDesign.name : "",
      frontAdjust: adjustOf(dState.transforms.front),
      backAdjust: hasBack ? adjustOf(dState.transforms.back) : null
    });
  });

  /* ======================================================================
     CARRITO
     ====================================================================== */
  var cartDialog = $("#cart-dialog");
  var cartBody = $("#cart-body");
  var cartCountLabel = $("#cart-count-label");
  var cartSubtotal = $("#cart-subtotal");
  var cartCustomNote = $("#cart-custom-note");
  var cartPersistNote = $("#cart-persist-note");
  var cartCheckout = $("#cart-checkout");
  var cartCloseBtn = $('[data-close="cart-dialog"]', cartDialog);
  var cart = [];
  var storageOk = true;

  function itemKey(item) {
    if (item.type === "catalog") {
      return ["catalog", item.productId, item.sizeId, item.colorId].join("|");
    }
    return item.key;
  }

  function sanitizeItem(raw) {
    if (!raw || typeof raw !== "object") { return null; }
    if (raw.type !== "catalog" && raw.type !== "custom") { return null; }

    var color = getColor(raw.colorId);
    var size = getSize(raw.sizeId);
    if (!color || !size) { return null; }

    var qty = Math.max(1, Math.min(MAX_QTY, Math.floor(Number(raw.qty)) || 1));

    if (raw.type === "catalog") {
      var product = getProduct(raw.productId);
      if (!product) { return null; }
      return {
        type: "catalog",
        productId: product.id,
        name: product.name,
        collection: getCollection(product.collection).name,
        colorId: color.id,
        colorLabel: color.name,
        sizeId: size.id,
        sizeLabel: size.name,
        unitPrice: size.price,
        qty: qty
      };
    }

    var safeKey = String(raw.key || "").replace(/[^a-zA-Z0-9_-]/g, "");
    if (!safeKey) { safeKey = "custom-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7); }
    var thumb = typeof raw.thumb === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(raw.thumb) ? raw.thumb : "";
    var designName = typeof raw.designName === "string" && raw.designName.trim()
      ? raw.designName.trim().slice(0, 120)
      : "diseño";
    var reverse = raw.reverse === true;
    var reverseShared = reverse ? raw.reverseShared !== false : false;
    var thumbBack = reverse && typeof raw.thumbBack === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(raw.thumbBack)
      ? raw.thumbBack
      : "";
    var reverseDesignName = "";
    if (reverse && !reverseShared) {
      reverseDesignName = typeof raw.reverseDesignName === "string" && raw.reverseDesignName.trim()
        ? raw.reverseDesignName.trim().slice(0, 120)
        : "archivo aparte";
    }

    return {
      type: "custom",
      key: safeKey,
      name: "ToteBag personalizada",
      designName: designName,
      colorId: color.id,
      colorLabel: color.name,
      sizeId: size.id,
      sizeLabel: size.name,
      unitPrice: size.price + (reverse ? REVERSE_PRICE : 0),
      qty: qty,
      thumb: thumb,
      thumbBack: thumbBack,
      reverse: reverse,
      reverseShared: reverseShared,
      reverseDesignName: reverseDesignName,
      frontAdjust: sanitizeAdjust(raw.frontAdjust),
      backAdjust: reverse ? sanitizeAdjust(raw.backAdjust) : null
    };
  }

  function loadCart() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) { return; }
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) { return; }
      cart = parsed.map(sanitizeItem).filter(Boolean);
    } catch (err) {
      cart = [];
      storageOk = false;
    }
  }

  function saveCart() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
      storageOk = true;
    } catch (err) {
      storageOk = false;
    }
  }

  function cartCount() {
    return cart.reduce(function (sum, item) { return sum + item.qty; }, 0);
  }

  function cartTotal() {
    return cart.reduce(function (sum, item) { return sum + item.qty * item.unitPrice; }, 0);
  }

  function addToCart(item) {
    var note = item.name + " añadido al carrito. Carrito abierto.";
    if (item.type === "catalog") {
      var key = itemKey(item);
      var existing = cart.filter(function (it) { return itemKey(it) === key; })[0];
      if (existing) {
        var nextQty = Math.min(MAX_QTY, existing.qty + item.qty);
        if (nextQty === existing.qty) {
          note = "Ya tienes el máximo de " + MAX_QTY + " unidades de " + item.name + " en el carrito.";
        }
        existing.qty = nextQty;
      } else {
        cart.push(item);
      }
    } else {
      cart.push(item);
    }
    saveCart();
    if (productDialog.open) { productDialog.close(); }
    renderCart();
    openCart();
    announce(note);
  }

  function cartItemHTML(item) {
    var key = esc(itemKey(item));
    var media;
    if (item.type === "catalog") {
      var product = getProduct(item.productId);
      var color = getColor(item.colorId);
      media = product && color
        ? bagVisualHTML(product, color, { className: "cart-item__thumb" })
        : '<span class="cart-item__thumb" aria-hidden="true"></span>';
    } else if (item.thumb && item.reverse && item.thumbBack) {
      media =
        '<div class="cart-item__thumbs">' +
          '<figure>' +
            '<img class="cart-item__thumb" src="' + esc(item.thumb) + '" alt="" width="52" height="65">' +
            '<figcaption class="cart-item__thumb-label">Frente</figcaption>' +
          "</figure>" +
          '<figure>' +
            '<img class="cart-item__thumb" src="' + esc(item.thumbBack) + '" alt="" width="52" height="65">' +
            '<figcaption class="cart-item__thumb-label">Reverso</figcaption>' +
          "</figure>" +
        "</div>";
    } else {
      media = item.thumb
        ? '<img class="cart-item__thumb" src="' + esc(item.thumb) + '" alt="" width="84" height="105">'
        : '<span class="cart-item__thumb" aria-hidden="true"></span>';
    }

    var customLine = "";
    if (item.type === "custom") {
      customLine = '<p class="cart-item__custom">Diseño personalizado · ' + esc(item.designName) + ". Adjúntalo en el chat.</p>";
      if (item.reverse) {
        var reversePrice = Math.max(0, item.unitPrice - getSize(item.sizeId).price);
        customLine += '<p class="cart-item__custom cart-item__reverse">' +
          (item.reverseShared ? "Reverso con el mismo diseño" : "Reverso · " + esc(item.reverseDesignName || "archivo aparte")) +
          " · + " + money(reversePrice) + "</p>";
      }
      if (item.frontAdjust) {
        var adjustCopy = "Ajustes: frente " + item.frontAdjust.scale + " % en (" + item.frontAdjust.x + ", " + item.frontAdjust.y + ")";
        if (item.reverse && item.backAdjust) {
          adjustCopy += " · reverso " + item.backAdjust.scale + " % en (" + item.backAdjust.x + ", " + item.backAdjust.y + ")";
        }
        customLine += '<p class="caption cart-item__adjust">' + adjustCopy + "</p>";
      }
    }
    var unitLine = item.qty > 1
      ? '<p class="caption cart-item__unit">Unitario: ' + money(item.unitPrice) + "</p>"
      : "";
    var label = esc(item.name + " — talla " + item.sizeLabel + ", color " + item.colorLabel + (item.reverse ? ", con reverso" : ""));

    return (
      '<li class="cart-item" data-key="' + key + '">' +
        media +
        '<div class="cart-item__main">' +
          '<div class="cart-item__top">' +
            '<p class="cart-item__name">' + esc(item.name) + "</p>" +
            '<button class="cart-item__remove" type="button" data-cart-action="remove" aria-label="Quitar ' + label + ' del carrito">' +
              '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M1.5 1.5l9 9M10.5 1.5l-9 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>' +
            "</button>" +
          "</div>" +
          '<p class="caption cart-item__meta">Talla ' + esc(item.sizeLabel) + " · Color " + esc(item.colorLabel) + "</p>" +
          customLine +
          '<div class="cart-item__bottom">' +
            '<div class="stepper stepper--sm" role="group" aria-label="Cantidad de ' + esc(item.name) + '">' +
              '<button class="stepper__btn" type="button" data-cart-action="dec" aria-label="Quitar una unidad de ' + label + '">−</button>' +
              '<span class="stepper__value" aria-live="polite">' + item.qty + "</span>" +
              '<button class="stepper__btn" type="button" data-cart-action="inc" aria-label="Añadir una unidad de ' + label + '"' + (item.qty >= MAX_QTY ? " disabled" : "") + ">+</button>" +
            "</div>" +
            '<p class="cart-item__price">' + money(item.unitPrice * item.qty) + "</p>" +
          "</div>" +
          unitLine +
        "</div>" +
      "</li>"
    );
  }

  function emptyCartHTML() {
    return (
      '<div class="cart-empty">' +
        '<p class="cart-empty__title">Tu carrito está vacío.</p>' +
        '<p class="cart-empty__text">Empieza con un diseño de nuestras colecciones o estampa el tuyo propio.</p>' +
        '<div class="cart-empty__links">' +
          '<button class="inline-btn" type="button" data-cart-goto="#colecciones">Ver colecciones</button>' +
          '<button class="inline-btn" type="button" data-cart-goto="#disena">Diseñar mi bolso</button>' +
        "</div>" +
      "</div>"
    );
  }

  function renderCart() {
    var count = cartCount();
    var hasCustom = cart.some(function (item) { return item.type === "custom"; });
    var needsReverseFiles = cart.some(function (item) {
      return item.type === "custom" && item.reverse && !item.reverseShared;
    });
    var isEmpty = cart.length === 0;

    cartCountLabel.textContent = count + (count === 1 ? " unidad" : " unidades");
    cartSubtotal.textContent = money(cartTotal());
    cartCheckout.disabled = isEmpty;
    cartCheckout.setAttribute("aria-disabled", isEmpty ? "true" : "false");
    cartCustomNote.hidden = !hasCustom;
    cartCustomNote.textContent = needsReverseFiles
      ? "Tienes bolsos personalizados: adjunta los archivos de diseño (frente y reverso) en el chat de WhatsApp."
      : "Uno de tus bolsos es personalizado: adjunta tu archivo de diseño en el chat de WhatsApp.";
    cartPersistNote.hidden = storageOk || isEmpty;

    var cartOpenBtn = $("#cart-open");
    $("#cart-count").textContent = "(" + count + ")";
    cartOpenBtn.setAttribute("aria-label", "Abrir carrito, " + count + (count === 1 ? " unidad" : " unidades"));

    var prevScroll = cartBody.scrollTop;
    cartBody.innerHTML = isEmpty
      ? emptyCartHTML()
      : '<ul class="cart-list">' + cart.map(cartItemHTML).join("") + "</ul>";
    cartBody.scrollTop = isEmpty ? 0 : prevScroll;
  }

  function openCart() {
    renderCart();
    if (!cartDialog.open) { cartDialog.showModal(); }
    cartBody.scrollTop = 0;
  }

  function handleCartAction(action, key) {
    var index = -1;
    for (var i = 0; i < cart.length; i++) {
      if (itemKey(cart[i]) === key) { index = i; break; }
    }
    if (index === -1) { return; }

    var item = cart[index];
    var removed = false;

    if (action === "inc") {
      item.qty = Math.min(MAX_QTY, item.qty + 1);
      announce(item.name + ": cantidad " + item.qty + ".");
    } else if (action === "dec") {
      if (item.qty > 1) {
        item.qty -= 1;
        announce(item.name + ": cantidad " + item.qty + ".");
      } else {
        cart.splice(index, 1);
        removed = true;
        announce(item.name + " quitado del carrito.");
      }
    } else if (action === "remove") {
      cart.splice(index, 1);
      removed = true;
      announce(item.name + " quitado del carrito.");
    } else {
      return;
    }

    saveCart();
    renderCart();

    // Devolver el foco a un control equivalente tras volver a pintar la lista
    var nextFocus = null;
    if (removed) {
      nextFocus = cartBody.querySelector('[data-cart-action="remove"]') || cartBody.querySelector('[data-cart-action="inc"]') || cartCloseBtn;
    } else {
      nextFocus = cartBody.querySelector('.cart-item[data-key="' + key + '"] [data-cart-action="' + action + '"]') || cartCloseBtn;
    }
    if (nextFocus) { nextFocus.focus(); }
  }

  cartBody.addEventListener("click", function (event) {
    var goto = event.target.closest("[data-cart-goto]");
    if (goto) {
      var target = goto.getAttribute("data-cart-goto");
      cartDialog.close();
      goToSection(target);
      return;
    }
    var btn = event.target.closest("[data-cart-action]");
    if (!btn) { return; }
    var holder = btn.closest(".cart-item");
    if (!holder) { return; }
    handleCartAction(btn.getAttribute("data-cart-action"), holder.getAttribute("data-key"));
  });

  function buildOrderMessage() {
    var lines = cart.map(function (item, index) {
      var name = item.name;
      if (item.type === "custom" && item.designName) {
        var detail = "archivo: " + item.designName;
        if (item.reverse) {
          detail += item.reverseShared
            ? "; reverso con el mismo diseño (+ " + money(REVERSE_PRICE) + ")"
            : "; reverso: archivo " + (item.reverseDesignName || "aparte") + " (+ " + money(REVERSE_PRICE) + ")";
        }
        name += " (" + detail + ")";
      }
      var line = (index + 1) + ". " + name + " — Talla " + item.sizeLabel + ", color " + item.colorLabel + " — " +
        item.qty + " × " + money(item.unitPrice) + " = " + money(item.unitPrice * item.qty);
      if (item.type === "custom" && item.frontAdjust) {
        var adjustLine = "   Ajustes: frente " + item.frontAdjust.scale + " % en (" + item.frontAdjust.x + ", " + item.frontAdjust.y + ")";
        if (item.reverse && item.backAdjust) {
          adjustLine += "; reverso " + item.backAdjust.scale + " % en (" + item.backAdjust.x + ", " + item.backAdjust.y + ")";
        }
        line += "\n" + adjustLine + ".";
      }
      return line;
    });
    var customs = cart.filter(function (item) { return item.type === "custom"; });
    var needsReverseFiles = customs.some(function (item) { return item.reverse && !item.reverseShared; });
    var usesSharedReverse = customs.some(function (item) { return item.reverse && item.reverseShared; });
    var parts = ["Hola, ToteBags. Quiero hacer este pedido:", ""];
    if (needsReverseFiles) {
      parts.push("Adjunto los archivos de diseño (frente y reverso) de mi ToteBag personalizada.", "");
    } else if (usesSharedReverse) {
      parts.push("Adjunto el archivo de mi diseño para la ToteBag personalizada (el reverso lleva el mismo diseño).", "");
    } else if (customs.length) {
      parts.push("Adjunto el archivo de mi diseño para la ToteBag personalizada.", "");
    }
    parts = parts.concat(lines, ["", "Total: " + money(cartTotal()), "", "Precios en pesos colombianos (COP)."]);
    return parts.join("\n");
  }

  cartCheckout.addEventListener("click", function () {
    if (!cart.length) { return; }
    openExternal(whatsappUrl(buildOrderMessage()));
  });

  /* ---------- Apertura / cierre de carrito y menú ---------- */
  $("#cart-open").addEventListener("click", function () {
    closeMenu();
    openCart();
  });
  $("#footer-cart").addEventListener("click", openCart);

  $$("[data-close]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var dialog = document.getElementById(btn.getAttribute("data-close"));
      if (dialog && dialog.open) { dialog.close(); }
    });
  });

  [productDialog, cartDialog].forEach(function (dialog) {
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) { dialog.close(); }
    });
  });

  /* ---------- Menú móvil ---------- */
  var menuToggle = $("#menu-toggle");
  var mobileNav = $("#mobile-nav");

  function closeMenu() {
    if (mobileNav.hidden) { return; }
    mobileNav.hidden = true;
    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.textContent = "Menú";
  }

  menuToggle.addEventListener("click", function () {
    var willOpen = mobileNav.hidden;
    mobileNav.hidden = !willOpen;
    menuToggle.setAttribute("aria-expanded", willOpen ? "true" : "false");
    menuToggle.textContent = willOpen ? "Cerrar" : "Menú";
  });

  mobileNav.addEventListener("click", function (event) {
    if (event.target.closest("a")) { closeMenu(); }
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !mobileNav.hidden) {
      closeMenu();
      menuToggle.focus();
    }
  });

  window.addEventListener("resize", function () {
    if (window.innerWidth > 900) { closeMenu(); }
  });

  /* ---------- Enlaces estáticos de WhatsApp ---------- */
  var genericMessage = "Hola, ToteBags. Quiero información sobre sus bolsos.";
  ["origin-whatsapp", "footer-whatsapp"].forEach(function (id) {
    var link = document.getElementById(id);
    if (!link) { return; }
    link.href = whatsappUrl(genericMessage);
    link.target = "_blank";
    link.rel = "noopener";
  });

  /* ---------- Inicio ---------- */
  loadCart();
  refreshDesignerUI();
  renderCart();
})();
