/* ==========================================================================
   INK & PANEL — Core Interactive Storefront JS
   Handles: Hero Slideshow, Cart Drawer (AJAX /cart.js), Predictive Search,
   Wishlist (localStorage), Quick View, Recently Viewed, PDP Variant & Zoom,
   Collection Dual Filtering & Sorting, Currency/Country Localization.
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_WISHLIST = 'inkpanel_wishlist_v1';
  const STORAGE_RECENT = 'inkpanel_recent_v1';

  const qs = (sel, root = document) => root.querySelector(sel);
  const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function formatMoney(cents) {
    const amount = (Number(cents) / 100).toFixed(2);
    const currency = (window.INK_PANEL && window.INK_PANEL.currency) || 'USD';
    const symbols = { USD: '$', EUR: '€', GBP: '£', JPY: '¥', CAD: 'CA$', AUD: 'A$' };
    const sym = symbols[currency] || '$';
    return `${sym}${amount}`;
  }

  /* ------------------------------------------------------------------------
     1. Announcement Bar Rotator
     ------------------------------------------------------------------------ */
  function initAnnouncementBar() {
    const items = qsa('.announcement-bar__item');
    if (items.length <= 1) return;
    let idx = 0;
    setInterval(() => {
      items[idx].classList.remove('is-active');
      idx = (idx + 1) % items.length;
      items[idx].classList.add('is-active');
    }, 4500);
  }

  /* ------------------------------------------------------------------------
     2. Mobile Navigation Drawer & Mega Menu Accessibility
     ------------------------------------------------------------------------ */
  function initNavigation() {
    const drawer = qs('#MobileNavDrawer');
    const openBtn = qs('[data-mobile-menu-open]');
    const closeBtns = qsa('[data-mobile-menu-close]');

    if (drawer && openBtn) {
      openBtn.addEventListener('click', () => {
        drawer.classList.add('is-open');
        drawer.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
      });
      closeBtns.forEach((btn) =>
        btn.addEventListener('click', () => {
          drawer.classList.remove('is-open');
          drawer.setAttribute('aria-hidden', 'true');
          document.body.style.overflow = '';
        })
      );
    }
  }

  /* ------------------------------------------------------------------------
     3. Hero Slideshow (3 Character Banners)
     ------------------------------------------------------------------------ */
  function initHeroSlideshow() {
    const root = qs('[data-hero-slideshow]');
    if (!root) return;
    const slides = qsa('.hero-slide', root);
    const dots = qsa('.hero-slideshow__dot', root);
    const prevBtn = qs('[data-hero-prev]', root);
    const nextBtn = qs('[data-hero-next]', root);
    if (!slides.length) return;

    let current = 0;
    let timer = null;

    function goTo(index) {
      current = (index + slides.length) % slides.length;
      slides.forEach((s, i) => {
        s.classList.toggle('is-active', i === current);
        s.setAttribute('aria-hidden', i === current ? 'false' : 'true');
      });
      dots.forEach((d, i) => d.classList.toggle('is-active', i === current));
    }

    function startAuto() {
      stopAuto();
      timer = setInterval(() => goTo(current + 1), 6500);
    }

    function stopAuto() {
      if (timer) clearInterval(timer);
    }

    dots.forEach((dot, i) =>
      dot.addEventListener('click', () => {
        goTo(i);
        startAuto();
      })
    );
    if (prevBtn) prevBtn.addEventListener('click', () => { goTo(current - 1); startAuto(); });
    if (nextBtn) nextBtn.addEventListener('click', () => { goTo(current + 1); startAuto(); });

    root.addEventListener('mouseenter', stopAuto);
    root.addEventListener('mouseleave', startAuto);

    goTo(0);
    startAuto();
  }

  /* ------------------------------------------------------------------------
     4. Drawer / Modal Helpers
     ------------------------------------------------------------------------ */
  function openDrawer(id) {
    const el = qs(`#${id}`);
    if (!el) return;
    el.classList.add('is-open');
    el.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeDrawer(el) {
    if (!el) return;
    el.classList.remove('is-open');
    el.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  function initDrawersAndModals() {
    qsa('[data-drawer-open]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        openDrawer(btn.getAttribute('data-drawer-open'));
      });
    });

    qsa('[data-drawer-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeDrawer(btn.closest('.drawer, .modal'));
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        qsa('.drawer.is-open, .modal.is-open').forEach(closeDrawer);
      }
    });
  }

  /* ------------------------------------------------------------------------
     5. Cart Drawer (Shopify AJAX Cart API)
     ------------------------------------------------------------------------ */
  async function fetchCart() {
    const res = await fetch(`${window.INK_PANEL.routes.cart_url}.js`, {
      headers: { Accept: 'application/json' }
    });
    return res.json();
  }

  function renderCart(cart) {
    const body = qs('#CartDrawerBody');
    const subtotalEl = qs('#CartDrawerSubtotal');
    const badgeEls = qsa('[data-cart-count]');
    const shippingText = qs('#CartFreeShippingText');
    const shippingFill = qs('#CartFreeShippingFill');

    badgeEls.forEach((b) => {
      b.textContent = cart.item_count;
      b.setAttribute('data-count', cart.item_count);
    });

    if (subtotalEl) {
      subtotalEl.textContent = formatMoney(cart.total_price);
    }

    if (!body) return;
    if (!cart.items || cart.items.length === 0) {
      body.innerHTML = `
        <div style="padding: 40px 0; text-align: center;">
          <p style="color: var(--color-text-muted); margin-bottom: 20px;">Your bag is currently empty.</p>
          <a href="/collections/all" class="btn btn-primary">Explore Collections</a>
        </div>`;
      return;
    }

    body.innerHTML = cart.items
      .map(
        (item, idx) => `
      <div class="cart-item" data-line="${idx + 1}">
        <img class="cart-item__img" src="${item.image || ''}" alt="${item.product_title}">
        <div>
          <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:4px;">
            <a href="${item.url}" class="font-heading" style="font-size:0.9rem; font-weight:600;">${item.product_title}</a>
            <button type="button" data-cart-remove="${idx + 1}" aria-label="Remove item" style="font-size:0.75rem; color:var(--color-text-muted); text-decoration:underline;">Remove</button>
          </div>
          ${item.variant_title && item.variant_title !== 'Default Title' ? `<div style="font-size:0.75rem; color:var(--color-text-muted); margin-bottom:4px;">${item.variant_title}</div>` : ''}
          ${item.personalization && item.personalization.length ? `<div style="font-size:0.75rem; background:#F7F7F7; padding:4px 8px; border-left:2px solid #111; margin-bottom:6px;">${item.personalization.map(p => `<strong>${p.label}:</strong> ${p.value.startsWith('/real-images/') ? `<a href="${p.value}" target="_blank" style="text-decoration:underline;">View File</a>` : p.value}`).join(' · ')}</div>` : ''}
          <div style="display:flex; align-items:center; justify-content:space-between; margin-top:8px;">
            <div class="qty-selector" style="height:32px; width:96px; grid-template-columns:28px 1fr 28px;">
              <button type="button" data-cart-qty="${idx + 1}" data-qty="${item.quantity - 1}" aria-label="Decrease">−</button>
              <input type="text" value="${item.quantity}" readonly aria-label="Quantity">
              <button type="button" data-cart-qty="${idx + 1}" data-qty="${item.quantity + 1}" aria-label="Increase">+</button>
            </div>
            <span style="font-weight:600; font-size:0.875rem;">${formatMoney(item.final_line_price)}</span>
          </div>
        </div>
      </div>`
      )
      .join('');

    qsa('[data-cart-qty]', body).forEach((btn) => {
      btn.addEventListener('click', () => {
        updateCartLine(Number(btn.dataset.cartQty), Number(btn.dataset.qty));
      });
    });

    qsa('[data-cart-remove]', body).forEach((btn) => {
      btn.addEventListener('click', () => {
        updateCartLine(Number(btn.dataset.cartRemove), 0);
      });
    });
  }

  async function updateCartLine(line, quantity) {
    const res = await fetch(`${window.INK_PANEL.routes.cart_change_url}.js`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ line, quantity: Math.max(0, quantity) })
    });
    const cart = await res.json();
    renderCart(cart);
  }

  async function addToCart(variantId, quantity = 1, personalization = []) {
    const res = await fetch(`${window.INK_PANEL.routes.cart_add_url}.js`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ id: variantId, quantity, personalization })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(err.description || 'Could not add item to bag.');
      return;
    }
    const cart = await fetchCart();
    renderCart(cart);
    openDrawer('CartDrawer');
  }

  window.INK_PANEL.collectPersonalization = async function (form) {
    const pers = [];
    if (!form) return pers;
    const designSel = qs('[data-design-select]', form);
    if (designSel) {
      if (!designSel.value) {
        designSel.focus();
        alert('Please select a Design option first.');
        return null;
      }
      pers.push({ label: 'Design', value: designSel.value });
    }
    for (const inp of qsa('[data-pers-text]', form)) {
      if (inp.value.trim()) pers.push({ label: inp.dataset.persLabel, value: inp.value.trim() });
    }
    for (const finp of qsa('[data-pers-file]', form)) {
      const file = finp.files?.[0];
      if (file) {
        const dataUrl = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file); });
        const up = await fetch('/api/buyer/upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filename: file.name, dataUrl }) });
        if (up.ok) {
          const d = await up.json();
          pers.push({ label: finp.dataset.persLabel, value: d.url });
        }
      }
    }
    return pers;
  };

  function initCart() {
    fetchCart().then(renderCart).catch(() => {});

    document.addEventListener('click', async (e) => {
      const quickAdd = e.target.closest('[data-quick-add]');
      if (quickAdd) {
        e.preventDefault();
        const variantId = quickAdd.getAttribute('data-variant-id');
        if (variantId) addToCart(variantId, 1);
      }
      const directBuy = e.target.closest('[data-direct-buy]');
      if (directBuy) {
        e.preventDefault();
        const variantId = directBuy.getAttribute('data-variant-id');
        if (variantId) {
          await fetch(`${window.INK_PANEL.routes.cart_add_url}.js`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ id: variantId, quantity: 1 })
          });
          window.location.href = '/checkout';
        }
      }
    });

    document.addEventListener('submit', async (e) => {
      const form = e.target.closest('form[data-ajax-cart]');
      if (!form) return;
      e.preventDefault();
      const variantId = qs('[name="id"]', form)?.value;
      const qty = Number(qs('[name="quantity"]', form)?.value || 1);
      const pers = await window.INK_PANEL.collectPersonalization(form);
      if (pers === null) return;
      if (variantId) addToCart(variantId, qty, pers);
    });
  }

  /* ------------------------------------------------------------------------
     6. Wishlist (localStorage)
     ------------------------------------------------------------------------ */
  function getWishlist() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_WISHLIST) || '[]');
    } catch {
      return [];
    }
  }

  function saveWishlist(list) {
    localStorage.setItem(STORAGE_WISHLIST, JSON.stringify(list));
    syncWishlistUI();
  }

  function toggleWishlistItem(item) {
    const list = getWishlist();
    const exists = list.findIndex((x) => x.handle === item.handle);
    if (exists >= 0) {
      list.splice(exists, 1);
    } else {
      list.unshift(item);
    }
    saveWishlist(list);
  }

  function syncWishlistUI() {
    const list = getWishlist();
    const handles = new Set(list.map((i) => i.handle));

    qsa('[data-wishlist-count]').forEach((el) => {
      el.textContent = list.length;
      el.setAttribute('data-count', list.length);
    });

    qsa('[data-wishlist-toggle]').forEach((btn) => {
      const handle = btn.getAttribute('data-product-handle');
      const active = handles.has(handle);
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    const drawerBody = qs('#WishlistDrawerBody');
    const pageGrid = qs('#WishlistPageGrid');
    const html = list.length
      ? list
          .map(
            (item) => `
        <div class="cart-item">
          <img class="cart-item__img" src="${item.image}" alt="${item.title}">
          <div>
            <div style="font-size:0.7rem; text-transform:uppercase; color:var(--color-text-muted);">${item.character || ''}</div>
            <a href="${item.url}" class="font-heading" style="font-size:0.95rem; font-weight:600; display:block; margin:2px 0 6px;">${item.title}</a>
            <div style="font-size:0.875rem; font-weight:600; margin-bottom:10px;">${item.price}</div>
            <div style="display:flex; gap:8px;">
              <a href="${item.url}" class="btn btn-primary btn-sm">Select Options</a>
              <button type="button" class="btn btn-secondary btn-sm" data-wishlist-remove="${item.handle}">Remove</button>
            </div>
          </div>
        </div>`
          )
          .join('')
      : '<p style="color:var(--color-text-muted); text-align:center; padding:40px 0;">Your wishlist is empty. Save your favorite character pieces to view them here.</p>';

    if (drawerBody) drawerBody.innerHTML = html;
    if (pageGrid) {
      pageGrid.innerHTML = list.length
        ? list
            .map(
              (item) => `
          <article class="product-card">
            <div class="product-card__media">
              <a href="${item.url}"><img class="product-card__img" src="${item.image}" alt="${item.title}"></a>
            </div>
            <div class="product-card__character">${item.character || ''}</div>
            <h3 class="product-card__title"><a href="${item.url}">${item.title}</a></h3>
            <div class="product-card__price"><span>${item.price}</span></div>
            <button type="button" class="btn btn-secondary btn-sm" style="margin-top:10px;" data-wishlist-remove="${item.handle}">Remove</button>
          </article>`
            )
            .join('')
        : '<p style="grid-column:1/-1; color:var(--color-text-muted); padding:40px 0;">No saved items in your wishlist yet.</p>';
    }
  }

  function initWishlist() {
    syncWishlistUI();
    document.addEventListener('click', (e) => {
      const toggle = e.target.closest('[data-wishlist-toggle]');
      if (toggle) {
        e.preventDefault();
        toggleWishlistItem({
          handle: toggle.dataset.productHandle,
          title: toggle.dataset.productTitle,
          url: toggle.dataset.productUrl,
          image: toggle.dataset.productImage,
          price: toggle.dataset.productPrice,
          character: toggle.dataset.productCharacter
        });
      }
      const removeBtn = e.target.closest('[data-wishlist-remove]');
      if (removeBtn) {
        const list = getWishlist().filter((i) => i.handle !== removeBtn.dataset.wishlistRemove);
        saveWishlist(list);
      }
    });
  }

  /* ------------------------------------------------------------------------
     7. Quick View Modal
     ------------------------------------------------------------------------ */
  function initQuickView() {
    const modal = qs('#QuickViewModal');
    const body = qs('#QuickViewBody');
    if (!modal || !body) return;

    document.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-quick-view]');
      if (!btn) return;
      e.preventDefault();
      const handle = btn.getAttribute('data-product-handle');
      openDrawer('QuickViewModal');
      body.innerHTML = '<p style="padding:40px; text-align:center;">Loading product details...</p>';

      try {
        const res = await fetch(`/products/${handle}.js`);
        const product = await res.json();
        const firstVariant = product.variants[0];
        const img = product.images[0] || '';
        const optionsHtml = product.options
          .filter((o) => o.name !== 'Title')
          .map(
            (opt, idx) => `
            <div class="pdp-option-group">
              <div class="pdp-option-header"><span>${opt.name}</span></div>
              <select class="pdp-select" data-qv-option="${idx}">
                ${opt.values.map((v) => `<option value="${v}">${v}</option>`).join('')}
              </select>
            </div>`
          )
          .join('');

        body.innerHTML = `
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:28px; align-items:start;">
            <div style="border:1px solid var(--color-border); aspect-ratio:1/1; background:var(--color-surface);">
              <img src="${img}" alt="${product.title}" style="width:100%; height:100%; object-fit:cover;">
            </div>
            <div>
              <div class="pdp-character">${product.vendor || 'INK & PANEL'}</div>
              <h2 class="pdp-title" style="font-size:1.6rem;">${product.title}</h2>
              <div class="pdp-price" data-qv-price>${formatMoney(firstVariant.price)}</div>
              <form data-ajax-cart id="QuickViewForm">
                <input type="hidden" name="id" value="${firstVariant.id}">
                <input type="hidden" name="quantity" value="1">
                ${optionsHtml}
                <button type="submit" class="btn btn-primary btn-full" ${!firstVariant.available ? 'disabled' : ''}>
                  ${firstVariant.available ? 'Add to Cart' : 'Sold Out'}
                </button>
              </form>
              <a href="/products/${product.handle}" style="display:inline-block; margin-top:14px; font-size:0.8125rem; text-decoration:underline;">View Full Product Details</a>
            </div>
          </div>`;

        const selects = qsa('[data-qv-option]', body);
        const idInput = qs('[name="id"]', body);
        const priceEl = qs('[data-qv-price]', body);
        selects.forEach((sel) => {
          sel.addEventListener('change', () => {
            const chosen = selects.map((s) => s.value);
            const match = product.variants.find((v) =>
              chosen.every((val, i) => v.options[i] === val)
            );
            if (match) {
              idInput.value = match.id;
              priceEl.textContent = formatMoney(match.price);
            }
          });
        });
      } catch {
        body.innerHTML = '<p style="padding:40px; text-align:center;">Unable to load product preview.</p>';
      }
    });
  }

  /* ------------------------------------------------------------------------
     8. Predictive Search
     ------------------------------------------------------------------------ */
  function initPredictiveSearch() {
    const input = qs('#PredictiveSearchInput');
    const results = qs('#PredictiveSearchResults');
    if (!input || !results) return;

    let debounce;
    input.addEventListener('input', () => {
      clearTimeout(debounce);
      const query = input.value.trim();
      if (query.length < 2) {
        results.innerHTML = '<p style="color:var(--color-text-muted); font-size:0.875rem;">Type at least 2 characters to search Snoopy, Pokémon, Mickey Mouse, Desk Mats, Phone Cases, or Blankets.</p>';
        return;
      }
      debounce = setTimeout(async () => {
        try {
          const url = `${window.INK_PANEL.routes.predictive_search_url}?q=${encodeURIComponent(query)}&resources[type]=product,collection&resources[limit]=6`;
          const res = await fetch(url);
          const data = await res.json();
          const products = data?.resources?.results?.products || [];
          if (!products.length) {
            results.innerHTML = '<p style="color:var(--color-text-muted);">No matching products found.</p>';
            return;
          }
          results.innerHTML = products
            .map(
              (p) => `
            <a href="${p.url}" class="cart-item" style="align-items:center;">
              <img class="cart-item__img" src="${p.image || ''}" alt="${p.title}">
              <div>
                <div style="font-size:0.7rem; text-transform:uppercase; color:var(--color-text-muted);">${p.vendor || ''}</div>
                <div class="font-heading" style="font-weight:600;">${p.title}</div>
                <div style="font-size:0.875rem;">${p.price}</div>
              </div>
            </a>`
            )
            .join('');
        } catch {
          results.innerHTML = '<p style="color:var(--color-text-muted);">Press Enter to view all search results.</p>';
        }
      }, 220);
    });
  }

  /* ------------------------------------------------------------------------
     9. PDP Gallery Zoom, Variant Selection & Recently Viewed
     ------------------------------------------------------------------------ */
  function initPDP() {
    const mainMedia = qs('[data-pdp-main-media]');
    const mainImg = qs('[data-pdp-main-img]');
    const thumbs = qsa('[data-pdp-thumb]');

    if (mainMedia && mainImg) {
      mainMedia.addEventListener('click', () => {
        mainMedia.classList.toggle('is-zoomed');
      });
      mainMedia.addEventListener('mousemove', (e) => {
        if (!mainMedia.classList.contains('is-zoomed')) return;
        const rect = mainMedia.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;
        mainImg.style.transformOrigin = `${x}% ${y}%`;
      });
    }

    thumbs.forEach((thumb) => {
      thumb.addEventListener('click', () => {
        thumbs.forEach((t) => t.classList.remove('is-active'));
        thumb.classList.add('is-active');
        if (mainImg) {
          mainImg.src = thumb.dataset.src;
          mainImg.alt = thumb.dataset.alt || '';
        }
      });
    });

    // Variant selector
    const variantJsonEl = qs('#ProductVariantsJSON');
    const form = qs('#PDPProductForm');
    if (variantJsonEl && form) {
      const variants = JSON.parse(variantJsonEl.textContent || '[]');
      const idInput = qs('[name="id"]', form);
      const priceEl = qs('[data-pdp-price]');
      const compareEl = qs('[data-pdp-compare-price]');
      const addBtn = qs('[data-pdp-add-btn]', form);

      function getSelectedOptions() {
        const groups = qsa('[data-option-index]');
        return groups.map((g) => {
          const select = qs('select', g);
          if (select) return select.value;
          const activeBtn = qs('.pdp-option-btn.is-selected', g);
          return activeBtn ? activeBtn.dataset.value : '';
        });
      }

      function filterAvailableOptionValues() {
        const groups = qsa('[data-option-index]', form);
        if (groups.length < 2) return;
        const primaryGroup = groups[0];
        const primaryVal = qs('select', primaryGroup)?.value || qs('.pdp-option-btn.is-selected', primaryGroup)?.dataset.value;
        if (!primaryVal) return;

        for (let i = 1; i < groups.length; i++) {
          const group = groups[i];
          const validVals = new Set(
            variants.filter((v) => v.options[0] === primaryVal).map((v) => v.options[i])
          );
          qsa('.pdp-option-btn', group).forEach((btn) => {
            const ok = validVals.has(btn.dataset.value);
            btn.style.display = ok ? '' : 'none';
          });
          const sel = qs('select', group);
          if (sel) {
            qsa('option', sel).forEach((opt) => {
              const ok = validVals.has(opt.value);
              opt.hidden = !ok;
              opt.disabled = !ok;
            });
          }
        }
      }

      function updateVariant() {
        filterAvailableOptionValues();
        let selected = getSelectedOptions();
        let match = variants.find((v) => selected.every((val, i) => v.options[i] === val));
        if (!match && selected.length > 1) {
          // Auto-snap to first valid variant matching the primary option (e.g. Woven Blanket -> 37 x 52 in)
          match = variants.find((v) => v.options[0] === selected[0]);
          if (match) {
            const groups = qsa('[data-option-index]', form);
            groups.forEach((g, idx) => {
              const targetVal = match.options[idx];
              qsa('.pdp-option-btn', g).forEach((b) => b.classList.toggle('is-selected', b.dataset.value === targetVal));
              const sel = qs('select', g);
              if (sel) sel.value = targetVal;
              const lbl = qs('[data-option-selected-label]', g);
              if (lbl) lbl.textContent = targetVal;
            });
          }
        }
        if (!match) return;
        idInput.value = match.id;
        if (priceEl) priceEl.textContent = formatMoney(match.price);
        if (compareEl) {
          if (match.compare_at_price && match.compare_at_price > match.price) {
            compareEl.textContent = formatMoney(match.compare_at_price);
            compareEl.style.display = 'inline';
          } else {
            compareEl.style.display = 'none';
          }
        }
        if (addBtn) {
          addBtn.disabled = !match.available;
          addBtn.textContent = match.available ? window.INK_PANEL.strings.addToCart : window.INK_PANEL.strings.soldOut;
        }
      }

      qsa('.pdp-option-btn', form).forEach((btn) => {
        btn.addEventListener('click', () => {
          const group = btn.closest('[data-option-index]');
          qsa('.pdp-option-btn', group).forEach((b) => b.classList.remove('is-selected'));
          btn.classList.add('is-selected');
          const label = qs('[data-option-selected-label]', group);
          if (label) label.textContent = btn.dataset.value;
          updateVariant();
        });
      });

      qsa('select[data-variant-select]', form).forEach((sel) => {
        sel.addEventListener('change', updateVariant);
      });

      const designSelect = qs('select[data-design-select]', form);
      if (designSelect) {
        designSelect.addEventListener('change', () => {
          const lbl = qs('[data-design-selected-label]', form);
          if (lbl) lbl.textContent = designSelect.value || 'Select an option';
          const opt = designSelect.options[designSelect.selectedIndex];
          const imgUrl = opt?.dataset?.designImage;
          const mainImg = qs('[data-pdp-main-img]');
          if (imgUrl && mainImg) mainImg.src = imgUrl;
        });
      }

      // Initialize valid option visibility on page load (e.g. hide 37 x 52 in when Velveteen Blanket is selected)
      filterAvailableOptionValues();
    }

    // Quantity selector
    qsa('[data-qty-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wrap = btn.closest('.qty-selector');
        const input = qs('input', wrap);
        const delta = Number(btn.dataset.qtyBtn);
        input.value = Math.max(1, Number(input.value || 1) + delta);
      });
    });

    // Recently Viewed
    const pdpRoot = qs('[data-pdp-product]');
    if (pdpRoot) {
      const item = {
        handle: pdpRoot.dataset.handle,
        title: pdpRoot.dataset.title,
        url: pdpRoot.dataset.url,
        image: pdpRoot.dataset.image,
        price: pdpRoot.dataset.price,
        character: pdpRoot.dataset.character
      };
      try {
        let recent = JSON.parse(localStorage.getItem(STORAGE_RECENT) || '[]');
        recent = [item, ...recent.filter((r) => r.handle !== item.handle)].slice(0, 8);
        localStorage.setItem(STORAGE_RECENT, JSON.stringify(recent));
      } catch {}
    }

    const recentGrid = qs('#RecentlyViewedGrid');
    if (recentGrid) {
      try {
        const currentHandle = pdpRoot?.dataset.handle;
        const recent = JSON.parse(localStorage.getItem(STORAGE_RECENT) || '[]')
          .filter((r) => r.handle !== currentHandle)
          .slice(0, 4);
        if (recent.length) {
          recentGrid.innerHTML = recent
            .map(
              (p) => `
            <article class="product-card">
              <div class="product-card__media">
                <a href="${p.url}"><img class="product-card__img" src="${p.image}" alt="${p.title}"></a>
              </div>
              <div class="product-card__character">${p.character}</div>
              <h3 class="product-card__title"><a href="${p.url}">${p.title}</a></h3>
              <div class="product-card__price"><span>${p.price}</span></div>
            </article>`
            )
            .join('');
        } else {
          const section = recentGrid.closest('section');
          if (section) section.style.display = 'none';
        }
      } catch {}
    }
  }

  /* ------------------------------------------------------------------------
     10. Collection Dual Filtering (Character + Product Category) & Sorting
     ------------------------------------------------------------------------ */
  function initCollectionFilters() {
    const grid = qs('#CollectionProductGrid');
    if (!grid) return;

    const cards = qsa('.product-card', grid);
    const charBtns = qsa('[data-filter-character]');
    const catBtns = qsa('[data-filter-category]');
    const sortSelect = qs('#CollectionSortSelect');
    const countEl = qs('#CollectionCount');

    let activeChar = 'all';
    let activeCat = 'all';

    // Support direct links like /collections/snoopy?category=desk-mats
    const params = new URLSearchParams(window.location.search);
    const urlCat = (params.get('category') || '').toLowerCase();
    const urlChar = (params.get('character') || '').toLowerCase();
    if (urlCat) {
      activeCat = urlCat.replace(/s$/, ''); // desk-mats -> desk-mat
      catBtns.forEach((b) => {
        const match = b.dataset.filterCategory === activeCat;
        b.classList.toggle('is-active', match);
      });
    }
    if (urlChar && charBtns.length) {
      activeChar = urlChar;
      charBtns.forEach((b) => {
        const match = b.dataset.filterCharacter === activeChar;
        b.classList.toggle('is-active', match);
      });
    }

    function applyFilterAndSort() {
      let visible = 0;
      cards.forEach((card) => {
        const cChar = (card.dataset.character || '').toLowerCase();
        const cCat = (card.dataset.category || '').toLowerCase();
        const matchChar = activeChar === 'all' || cChar.includes(activeChar);
        const matchCat = activeCat === 'all' || cCat.includes(activeCat);
        const show = matchChar && matchCat;
        card.style.display = show ? '' : 'none';
        if (show) visible++;
      });

      if (countEl) {
        countEl.textContent = `${visible} product${visible === 1 ? '' : 's'}`;
      }

      if (sortSelect) {
        const mode = sortSelect.value;
        const sorted = [...cards].sort((a, b) => {
          const pa = Number(a.dataset.priceCents || 0);
          const pb = Number(b.dataset.priceCents || 0);
          if (mode === 'price-ascending') return pa - pb;
          if (mode === 'price-descending') return pb - pa;
          return Number(a.dataset.index || 0) - Number(b.dataset.index || 0);
        });
        sorted.forEach((c) => grid.appendChild(c));
      }
    }

    charBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        charBtns.forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        activeChar = btn.dataset.filterCharacter;
        applyFilterAndSort();
      });
    });

    catBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        catBtns.forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        activeCat = btn.dataset.filterCategory;
        applyFilterAndSort();
      });
    });

    if (sortSelect) {
      sortSelect.addEventListener('change', applyFilterAndSort);
    }

    if (activeChar !== 'all' || activeCat !== 'all') {
      applyFilterAndSort();
    }
  }

  function initProductScrollers() {
    qsa('[data-product-scroll]').forEach((shell, shellIdx) => {
      const track = qs('[data-product-scroll-track]', shell);
      const prevBtn = qs('[data-scroll-prev]', shell);
      const nextBtn = qs('[data-scroll-next]', shell);
      if (!track) return;

      const cardStep = () => {
        const firstCard = qs('.product-scroll-item', track);
        if (!firstCard) return 280;
        const gap = parseFloat(getComputedStyle(track).gap || '18') || 18;
        return Math.round(firstCard.getBoundingClientRect().width + gap);
      };

      const advanceOne = (dir = 1) => {
        const step = cardStep();
        const maxScroll = track.scrollWidth - track.clientWidth;
        if (maxScroll <= 4) return;
        if (dir > 0 && track.scrollLeft >= maxScroll - 8) {
          track.scrollTo({ left: 0, behavior: 'smooth' });
        } else if (dir < 0 && track.scrollLeft <= 8) {
          track.scrollTo({ left: maxScroll, behavior: 'smooth' });
        } else {
          track.scrollBy({ left: dir * step, behavior: 'smooth' });
        }
      };

      if (prevBtn) prevBtn.addEventListener('click', () => advanceOne(-1));
      if (nextBtn) nextBtn.addEventListener('click', () => advanceOne(1));

      let paused = false;
      shell.addEventListener('mouseenter', () => { paused = true; });
      shell.addEventListener('mouseleave', () => { paused = false; });
      shell.addEventListener('touchstart', () => { paused = true; }, { passive: true });
      shell.addEventListener('touchend', () => { setTimeout(() => { paused = false; }, 3500); }, { passive: true });

      setInterval(() => {
        if (!paused && document.visibilityState === 'visible') {
          advanceOne(1);
        }
      }, 3200 + (shellIdx % 3) * 400);
    });
  }

  /* ------------------------------------------------------------------------
     Init All
     ------------------------------------------------------------------------ */
  document.addEventListener('DOMContentLoaded', () => {
    initAnnouncementBar();
    initNavigation();
    initHeroSlideshow();
    initProductScrollers();
    initDrawersAndModals();
    initCart();
    initWishlist();
    initQuickView();
    initPredictiveSearch();
    initPDP();
    initCollectionFilters();
  });
})();
