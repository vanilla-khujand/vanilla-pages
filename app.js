/* =========================================================================
   VANILLA SIGNATURE EXPERIENCE — Mini App
   Экранная навигация + каталог + корзина + оформление (бизнес-логика сохранена).
   ========================================================================= */
(function () {
    'use strict';

    /* ---------- Состояние ---------- */
    var state = {
        data: null,
        column: 'kitchen',
        accordionOpen: { kitchen: true, bar: false, dessert: false }, // аккордеон «Кухня»/«Бар»/«Десерты»: какие разделы раскрыты
        cart: {},            // dishId -> qty
        dishIndex: {},       // dishId -> dish
        catIndex: {},        // catId -> category
        favorites: {},       // dishId -> true
        view: 'home',
        prevView: 'menu',
        menuCategory: null,  // null = все
        menuQuery: '',
        menuSort: 'asc',
        deliveryType: 'delivery',
        paymentMethod: 'cash',
        selectedBank: null,   // выбранный банк при оплате переводом
        banks: [],            // список банков из get-banks
        myOrders: [],         // заказы ТОЛЬКО текущего пользователя (с сервера)
        me: null,             // профиль текущего клиента (имя, телефон, согласие)
        globalDiscount: null, // глобальная скидка (включается админом для всех заказов)
        clientToken: null,   // идемпотентность оформления
        submitting: false,   // защита от многократного нажатия
        reviews: [],         // одобренные отзывы (публичные)
        myReviews: [],       // мои отзывы (статус, ответ администратора)
        eligibleOrders: [],  // мои завершённые заказы с флагом has_review
        review: { orderId: '', rating: 0, comment: '', photo: '' }, // форма отзыва
        banners: [],         // активные баннеры (в окне показа, из Supabase)
        bannerIndex: 0,      // индекс активного слайда карусели
        bannerTimer: null,   // таймер автосмены баннеров
        dessertShowcase: null, // актуальная витрина десертов { photo_url, updated_at }
        chatReturnView: 'home', // куда вернуться после чата
        chatReturnOrderId: '',  // текущий заказ чата
        currentOrderId: '',     // последний открытый заказ
        searchReturnView: 'home', // куда вернуться из экрана поиска
        editOrderId: null,      // id заказа в клиентской модалке редактирования
        editOrderBusy: false,   // защита от параллельных изменений
        editOrderData: null     // загруженный заказ для модалки редактирования
    };

    var CART_KEY = 'vanilla_delivery_cart_v1';
    var FAV_KEY = 'vanilla_delivery_favs_v1';
    var LAST_ORDER_KEY = 'vanilla_delivery_last_order_v1';
    var LAST_INFO_KEY = 'vanilla_delivery_last_info_v1';
    var BANNER_IMP_KEY = 'vanilla_banner_imp_'; // дедуп показов баннера на сессию

    // Telegram-username кафе для кнопки «Уточнить наличие» (витрина десертов).
    // ВАЖНО: замените на актуальный username кафе, если он изменится.
    var CAFE_TELEGRAM_USERNAME = 'urnv10';

    // Порядок категорий внутри разделов (как в QR-меню). Неизвестные id — в конец.
    var KITCHEN_ORDER = ['zavtrak', 'omlety', 'bliny', 'sandwichi', 'pasta', 'salaty', 'supy', 'burgery', 'pizza', 'sousy', 'vtoroe', 'sneki'];
    var BAR_ORDER = ['kofe', 'nekofe', 'ayskofe', 'teplye', 'chai', 'aysti', 'freshi', 'milkshejki', 'holodnye'];
    var DESSERT_ORDER = ['deserty'];

    // Иконки-стрелки для аккордеона и строк категорий.
    var CHEVRON_RIGHT_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>';
    var CHEVRON_DOWN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';

    /* Человекочитаемые названия статусов заказа (ключи совпадают с БД) */
    var STATUS_LABELS = {
        new: 'Новый',
        accepted: 'Принят',
        cooking: 'Готовится',
        ready: 'Готов к выдаче',
        delivering: 'Доставляется',
        done: 'Выполнен',
        canceled: 'Отменён'
    };

    /* Реальные блюда для подборок на главной (редакционная выборка из меню) */
    var CURATED = {
        popular: ['burgery-1', 'pizza-2', 'salaty-2', 'pasta-3', 'kofe-8', 'bliny-6'],
        hits: ['burgery-7', 'pizza-5', 'vtoroe-2', 'milkshejki-1', 'kofe-5', 'supy-1'],
        coffee: ['kofe-5', 'kofe-9', 'ayskofe-2', 'ayskofe-4', 'milkshejki-1', 'nekofe-1'],
        desserts: ['bliny-6', 'bliny-5', 'bliny-2', 'bliny-1']
    };

    /* Категории-плитки на главной (реальные категории) */
    var HOME_CATS = ['zavtrak', 'burgery', 'pizza', 'pasta', 'salaty', 'kofe', 'milkshejki', 'holodnye'];

    /* Слайды hero (реальные фото из категорий) */
    var HERO_SLIDES = [
        { ref: 'photos/foto17.jpg', tag: 'Vanilla Signature', title: 'Вкус, к которому хочется возвращаться', sub: 'Любимые блюда и десерты Vanilla — теперь у вас дома' },
        { ref: 'photos/foto24.jpg', tag: 'Шеф рекомендует', title: 'Свежие блюда каждый день', sub: 'Доставка по всему Худжанду — без минимальной суммы' },
        { ref: 'photos/capuchino.jpg', tag: 'Кофе с собой', title: 'Кофе и десерты Vanilla', sub: 'Самовывоз или доставка к вашему порогу' }
    ];

    /* ---------- Утилиты ---------- */
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
        });
    }
    function photoUrl(ref) {
        return (window.VANILLA_DELIVERY && VANILLA_DELIVERY.photoUrl) ? VANILLA_DELIVERY.photoUrl(ref) : (ref || '');
    }
    function parsePrice(p) {
        var n = parseFloat(String(p == null ? '' : p).replace(',', '.'));
        return isNaN(n) ? 0 : n;
    }
    function formatPrice(n) {
        n = Number(n) || 0;
        return (Math.round(n * 100) / 100) + ' смн';
    }
    // Итог заказа для клиента: сумма позиций + стоимость доставки (если сотрудник её внёс).
    function orderTotal(o) {
        return (Number(o && o.total) || 0) + (Number(o && o.delivery_fee) || 0);
    }
    // Блюдо без реальной цены (например, '0 смн') не показываем в каталоге.
    function hasRealPrice(d) {
        return !!(d && parsePrice(d.price) > 0);
    }
    // Стоп-лист: блюдо, которое админ скрыл (available=false), не показываем в меню.
    function isAvailable(d) {
        return !!(d && d.available !== false);
    }
    function dishPhoto(d) {
        return d && d.photo ? photoUrl(d.photo) : '';
    }
    function monogram(d) {
        return (d && d.name) ? esc(d.name.charAt(0).toUpperCase()) : 'V';
    }
    function localDateStr() {
        var d = new Date();
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
    // Блюдо — активная новинка: NEW включён и сегодня в пределах [new_from, new_until].
    function isNewDish(d) {
        if (!d || d.new !== true) return false;
        var today = localDateStr();
        if (d.new_from && today < d.new_from) return false;
        if (d.new_until && today > d.new_until) return false;
        return true;
    }
    function newBadgeHtml() {
        return '<span class="new-badge">NEW</span>';
    }
    function lastInfo() {
        try { return JSON.parse(localStorage.getItem(LAST_INFO_KEY) || 'null'); } catch (e) { return null; }
    }
    function saveLastInfo(info) {
        try { localStorage.setItem(LAST_INFO_KEY, JSON.stringify(info)); } catch (e) { }
    }

    // Последний заказ ТОЛЬКО текущего пользователя (из ответа сервера my-orders),
    // а не из localStorage — чтобы кэш чужого/прошлого пользователя не показывался.
    function latestMyOrder() {
        var orders = state.myOrders || [];
        var active = orders.filter(function (o) { return isActiveStatus(o.status); });
        return active[0] || orders[0] || null;
    }
    function statusLabel(s) {
        return STATUS_LABELS[s] || (s ? String(s) : 'Новый');
    }
    // Приводим объект заказа с сервера к форме lastInfo для локального кэша.
    function orderToInfo(o, prev) {
        prev = prev || {};
        return {
            id: o.id,
            status: o.status || 'new',
            total: Number(o.total) || 0,
            delivery_fee: (o.delivery_fee != null) ? Number(o.delivery_fee) : (prev.delivery_fee != null ? Number(prev.delivery_fee) : null),
            items: (o.items && o.items.length) ? o.items : (prev.items || []),
            customer_name: o.contact_name || prev.customer_name || '',
            customer_phone: o.contact_phone || prev.customer_phone || '',
            delivery_type: o.delivery_type || prev.delivery_type,
            payment_method: o.payment_method || prev.payment_method,
            bank: (o.bank != null) ? o.bank : (prev.bank || ''),
            address: (o.address != null) ? o.address : (prev.address || ''),
            comment: (o.comment != null) ? o.comment : (prev.comment || ''),
            time: Date.now()
        };
    }
    function genId() {
        try {
            if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
        } catch (e) { }
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
            var r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
            return v.toString(16);
        });
    }
    function debounce(fn, wait) {
        var t = null;
        return function () {
            var ctx = this, args = arguments;
            clearTimeout(t);
            t = setTimeout(function () { fn.apply(ctx, args); }, wait);
        };
    }

    /* ---------- Хранилище ---------- */
    function loadCart() {
        try { var raw = localStorage.getItem(CART_KEY); if (raw) state.cart = JSON.parse(raw) || {}; } catch (e) { state.cart = {}; }
    }
    function saveCart() {
        try { localStorage.setItem(CART_KEY, JSON.stringify(state.cart)); } catch (e) { }
    }
    function loadFavorites() {
        try { var raw = localStorage.getItem(FAV_KEY); if (raw) state.favorites = JSON.parse(raw) || {}; } catch (e) { state.favorites = {}; }
    }
    function saveFavorites() {
        try { localStorage.setItem(FAV_KEY, JSON.stringify(state.favorites)); } catch (e) { }
    }

    /* ---------- Корзина ---------- */
    function cartCount() {
        return Object.keys(state.cart).reduce(function (s, id) { return s + (state.cart[id] || 0); }, 0);
    }
    function cartTotal() {
        var t = 0;
        Object.keys(state.cart).forEach(function (id) {
            var d = state.dishIndex[id];
            if (d && state.cart[id] > 0) t += parsePrice(d.price) * state.cart[id];
        });
        return t;
    }

    // Персональная скидка клиента (назначается админом в карточке клиента).
    // Процент хранится на сервере в customers.discount_pct и приходит в state.me.
    function personalDiscountPct() {
        var c = state.me;
        if (!c) return 0;
        var p = Number(c.discount_pct);
        if (!isFinite(p) || p <= 0) return 0;
        if (p > 100) p = 100;
        return p;
    }
    // Глобальная скидка (переключатель в админке, раздел «Скидки»).
    // Хранится в settings key='discount' value={enabled, percent}, приходит в state.globalDiscount.
    function globalDiscountPct() {
        var g = state.globalDiscount;
        if (!g || g.enabled !== true) return 0;
        var p = Number(g.percent);
        if (!isFinite(p) || p <= 0) return 0;
        if (p > 100) p = 100;
        return p;
    }
    // Эффективная скидка: глобальная применяется ко всем заказам автоматически,
    // персональная остаётся более высоким индивидуальным override (не складываются).
    function discountPct() {
        return Math.max(personalDiscountPct(), globalDiscountPct());
    }
    function discountAmount() {
        var p = discountPct();
        if (!p) return 0;
        return Math.round((cartTotal() * p) / 100);
    }
    function cartTotalFinal() {
        var d = discountAmount();
        return cartTotal() - d > 0 ? cartTotal() - d : 0;
    }
    function cartItems() {
        return Object.keys(state.cart).filter(function (id) { return state.cart[id] > 0; }).map(function (id) {
            var d = state.dishIndex[id] || {};
            return { dish_id: id, name: d.name || '', price: parsePrice(d.price), qty: state.cart[id] };
        });
    }
    function addDish(id) { state.cart[id] = (state.cart[id] || 0) + 1; haptic('light'); afterCartChange(id); }
    function decDish(id) {
        if (!state.cart[id]) return;
        state.cart[id]--;
        if (state.cart[id] <= 0) delete state.cart[id];
        afterCartChange(id);
    }
    function removeDish(id) { delete state.cart[id]; afterCartChange(id); }
    function toggleFavorite(id) {
        if (state.favorites[id]) delete state.favorites[id]; else state.favorites[id] = true;
        saveFavorites();
        renderFavorites();
        updateFavButtons();
    }

    function afterCartChange(id) {
        saveCart();
        var count = cartCount();
        var total = cartTotalFinal();
        refreshCartbar(count, total);
        if (id) updateQtyControl(id); else updateQtyControls();
        if (state.view === 'cart') renderCartPage();
        if (!document.getElementById('checkout-overlay').hidden) renderOrderSummary();
        if (window.VANILLA_MOTION) window.VANILLA_MOTION.onCartChange(count, total);
    }

    function qtyHtml(id) {
        var q = state.cart[id] || 0;
        if (q === 0) {
            return '<button type="button" class="add-btn" data-act="plus" data-id="' + esc(id) + '" aria-label="Добавить">' +
                '<span class="add-plus">+</span><span class="add-text">Добавить</span></button>';
        }
        return '<button type="button" class="qty-btn minus" data-act="minus" data-id="' + esc(id) + '">−</button>' +
            '<span class="qty-num">' + q + '</span>' +
            '<button type="button" class="qty-btn plus" data-act="plus" data-id="' + esc(id) + '">+</button>';
    }

    function updateQtyControls() {
        Array.prototype.forEach.call(document.querySelectorAll('.qty-ctrl[data-id]'), function (el) {
            el.innerHTML = qtyHtml(el.getAttribute('data-id'));
        });
        var ddAdd = document.querySelector('.dd-actions .add-btn');
        if (ddAdd) ddAdd.textContent = 'Добавить в корзину';
    }

    // Точечное обновление количества одного блюда (без перерисовки всего документа).
    function updateQtyControl(id) {
        Array.prototype.forEach.call(document.querySelectorAll('.qty-ctrl[data-id]'), function (el) {
            if (el.getAttribute('data-id') === id) el.innerHTML = qtyHtml(id);
        });
        var ddAdd = document.querySelector('.dd-actions .add-btn');
        if (ddAdd && ddAdd.getAttribute('data-id') === id) ddAdd.textContent = 'Добавить в корзину';
    }

    function updateFavButtons() {
        Array.prototype.forEach.call(document.querySelectorAll('.fav-btn[data-fav]'), function (el) {
            var id = el.getAttribute('data-fav');
            var on = !!state.favorites[id];
            el.classList.toggle('active', on);
            el.textContent = on ? '♥' : '♡';
        });
    }

    function refreshCartbar(count, total) {
        if (typeof count === 'undefined') count = cartCount();
        if (typeof total === 'undefined') total = cartTotalFinal();
        var bar = document.getElementById('cartbar');
        var onSubPage = state.view === 'cart' || state.view === 'order' || state.view === 'chat';
        bar.hidden = (count === 0 || onSubPage);
        document.body.classList.toggle('has-cartbar', count > 0 && !onSubPage);
        document.getElementById('cart-count').textContent = count;
        document.getElementById('cart-total').textContent = formatPrice(total);
        var hc = document.getElementById('nav-cart-count');
        if (hc) hc.textContent = count;
        var nb = document.getElementById('nav-cart-badge');
        if (nb) { nb.textContent = count; nb.hidden = (count === 0); }
        var pc = document.getElementById('cart-page-count');
        if (pc) pc.textContent = count;
        var tb = document.getElementById('tb-cart');
        if (tb) tb.classList.toggle('has-items', count > 0);
    }

    /* ---------- Рендер: фото / плейсхолдер ---------- */
    function photoOrPlaceholder(d, cls, monoSize) {
        var url = dishPhoto(d);
        if (url) return '<img src="' + esc(url) + '" alt="" loading="lazy" decoding="async">';
        return '<div class="dish-ph"><span style="font-size:' + (monoSize || 34) + 'px">' + monogram(d) + '</span></div>';
    }

    /* Скелетоны — показываются до первой загрузки меню/заказа. */
    function skeletonMenuHtml(n) {
        var out = '';
        for (var i = 0; i < (n || 4); i++) {
            out += '<div class="skel-menu-card"><div class="skel skel-ph"></div><div class="skel-body">' +
                '<div class="skel skel-line w60"></div>' +
                '<div class="skel skel-line w80"></div>' +
                '<div class="skel skel-line w60"></div>' +
            '</div></div>';
        }
        return out;
    }

    /* ---------- Рендер: главная ---------- */
    function renderHero() {
        var el = document.getElementById('hero');
        if (!el) return;
        var slide = HERO_SLIDES.length ? HERO_SLIDES[0] : { ref: '', tag: 'Vanilla Signature' };
        var bg = slide.ref ? photoUrl(slide.ref) : '';
        el.innerHTML =
            '<div class="hero-premium">' +
                '<div class="hero-premium-media" role="img" aria-label="' + esc(slide.tag || 'Vanilla Signature') + '" style="background-image:url(\'' + esc(bg) + '\')"></div>' +
                '<div class="hero-premium-body">' +
                    '<span class="hero-premium-eyebrow">Vanilla Delivery</span>' +
                    '<h1 class="hero-premium-title">С Новым годом!</h1>' +
                    '<p class="hero-premium-sub">Праздничное меню к вашему столу — доставка по всему Худжанду</p>' +
                    '<button class="btn btn-gold" type="button" data-view="menu">Открыть меню</button>' +
                '</div>' +
            '</div>';
    }

    function renderHomeCategories() {
        var el = document.getElementById('home-cats');
        if (!el) return;
        var html = '';
        HOME_CATS.forEach(function (cid) {
            var cat = state.catIndex[cid];
            if (!cat) return;
            var bg = (cat.photos && cat.photos[0]) ? photoUrl(cat.photos[0]) : '';
            var n = (cat.dishes || []).filter(function (d) { return hasRealPrice(d) && isAvailable(d); }).length;
            html += '<button class="cat-tile" type="button" data-cat="' + esc(cid) + '">' +
                (bg ? '<span class="ct-bg" style="background-image:url(\'' + esc(bg) + '\')"></span>' : '') +
                '<span class="ct-name">' + esc(cat.title) + '</span>' +
                '<span class="ct-count">' + n + '</span>' +
                '</button>';
        });
        el.innerHTML = html;
    }

    function renderHomeSection(elId, ids) {
        var el = document.getElementById(elId);
        if (!el) return;
        var html = '';
        ids.forEach(function (id) {
            var d = state.dishIndex[id];
            if (!d || !hasRealPrice(d) || !isAvailable(d)) return;
            html += dishCardHtml(d);
        });
        el.innerHTML = html || '<div class="muted" style="padding:0 18px">Скоро появится</div>';
    }

    function dishCardHtml(d) {
        var off = d.available === false;
        return '<div class="dish-card" data-dish="' + esc(d.id) + '">' +
            '<div class="dc-photo">' + photoOrPlaceholder(d) + (isNewDish(d) ? newBadgeHtml() : '') + '</div>' +
            '<div class="dc-body">' +
            '<h3 class="dc-name">' + esc(d.name) + '</h3>' +
            '<div class="dc-en">' + esc(d.en || '') + '</div>' +
            '<div class="dc-foot"><span class="dc-price">' + esc(d.price) + '</span>' +
            (off ? '<span class="muted" style="font-size:11px">Нет в наличии</span>' : '<span class="qty-ctrl" data-id="' + esc(d.id) + '">' + qtyHtml(d.id) + '</span>') +
            '</div></div></div>';
    }

    function renderPromo() {
        var el = document.getElementById('home-special');
        if (!el) return;
        el.innerHTML =
            '<span class="promo-pine" aria-hidden="true">' + '<svg viewBox="0 0 80 60" fill="none" aria-hidden="true"><path d="M8 44 C 30 28, 56 26, 74 32" stroke="#174B38" stroke-width="2" stroke-linecap="round"/><g stroke="#174B38" stroke-width="1.6" stroke-linecap="round"><path d="M16 40 L 23 28"/><path d="M20 38 L 13 26"/><path d="M28 34 L 36 22"/><path d="M32 33 L 24 21"/><path d="M42 31 L 51 19"/><path d="M46 30 L 37 18"/><path d="M57 29 L 66 19"/><path d="M61 29 L 53 18"/><path d="M70 30 L 78 24"/><path d="M72 31 L 66 22"/></g></svg>' + '</span>' +
            '<span class="promo-orn promo-orn-1" aria-hidden="true"></span>' +
            '<span class="promo-orn promo-orn-2" aria-hidden="true"></span>' +
            '<span class="eyebrow">Праздничное предложение</span>' +
            '<h3>Праздничная доставка по всему Худжанду</h3>' +
            '<p>Без минимальной суммы — привезём любимые блюда Vanilla к новогоднему столу. Стоимость доставки уточняет сотрудник при подтверждении.</p>' +
            '<div class="gold-rule"></div>' +
            '<p>Самовывоз: г. Худжанд, ул. Рахим Чалил, 63А — ориентир гостиница «Худжанд Делюкс».</p>' +
            '<button class="btn btn-gold" type="button" data-view="menu" style="margin-top:16px">Сделать заказ</button>';
    }

    function renderHome() {
        renderHero();
        renderHomeCategories();
        renderHomeSection('home-popular', CURATED.popular);
        renderHomeSection('home-hits', CURATED.hits);
        renderHomeSection('home-coffee', CURATED.coffee);
        renderHomeSection('home-desserts', CURATED.desserts);
        renderPromo();
        renderHomeOrder();
        updateQtyControls();
    }

    /* ---------- Рендер: баннеры и акции ---------- */
    // Баннер показываем, только если он активен и сегодня в окне [start_date, end_date].
    // Даты YYYY-MM-DD сравниваются лексикографически (что корректно для ISO-дат).
    function bannerInWindow(b) {
        if (!b || b.active === false) return false;
        var today = localDateStr();
        if (b.start_date && today < b.start_date) return false;
        if (b.end_date && today > b.end_date) return false;
        return true;
    }

    function loadBanners() {
        return VANILLA_DELIVERY.listBanners().then(function (res) {
            state.banners = (res && res.ok && Array.isArray(res.banners))
                ? res.banners.filter(bannerInWindow)
                : [];
            renderBanners();
        }).catch(function () {
            state.banners = [];
            renderBanners();
        });
    }

    // Показ баннера считаем один раз на баннер на сессию (sessionStorage),
    // чтобы технические перерисовки/обновления не раздували impressions.
    function recordBannerImpression(bannerId) {
        if (!bannerId || state.view !== 'home') return;
        var block = document.getElementById('home-banners-block');
        if (block && block.hidden) return;
        try {
            var key = BANNER_IMP_KEY + bannerId;
            if (sessionStorage.getItem(key)) return;
            sessionStorage.setItem(key, '1');
        } catch (e) { }
        VANILLA_DELIVERY.bannerEvent(bannerId, 'impression').catch(function () { });
    }

    function setBannerSlide(idx) {
        var el = document.getElementById('home-banners');
        var n = state.banners.length;
        if (!el || !n) return;
        if (idx < 0) idx = n - 1;
        if (idx >= n) idx = 0;
        state.bannerIndex = idx;
        Array.prototype.forEach.call(el.querySelectorAll('.banner-slide'), function (s, i) {
            s.classList.toggle('active', i === idx);
        });
        Array.prototype.forEach.call(el.querySelectorAll('.banner-dot'), function (d, i) {
            d.classList.toggle('active', i === idx);
        });
        recordBannerImpression(state.banners[idx].id);
    }

    function startBannerAutoplay() {
        stopBannerAutoplay();
        if (state.banners.length <= 1) return;
        state.bannerTimer = setInterval(function () {
            if (document.hidden || state.view !== 'home') return;
            setBannerSlide(state.bannerIndex + 1);
        }, 5000);
    }

    function stopBannerAutoplay() {
        if (state.bannerTimer) { clearInterval(state.bannerTimer); state.bannerTimer = null; }
    }

    function bannerSlideHtml(b, i) {
        var img = b.photo ? '<div class="banner-bg" style="background-image:url(\'' + esc(b.photo) + '\')"></div>' : '';
        var title = b.title ? '<h3>' + esc(b.title) + '</h3>' : '';
        var desc = b.description ? '<p>' + esc(b.description) + '</p>' : '';
        var btn = b.button_text ? '<button class="banner-cta" type="button" data-banner-btn="' + i + '">' + esc(b.button_text) + '</button>' : '';
        return '<div class="banner-slide' + (i === state.bannerIndex ? ' active' : '') + '" data-banner-slide="' + i + '">' +
            img +
            '<div class="banner-shade"></div>' +
            '<div class="banner-copy">' + title + desc + btn + '</div>' +
            '</div>';
    }

    function renderBanners() {
        var block = document.getElementById('home-banners-block');
        var el = document.getElementById('home-banners');
        if (!block || !el) return;
        var banners = state.banners;
        if (!banners.length) {
            stopBannerAutoplay();
            block.hidden = true;
            el.innerHTML = '';
            return;
        }
        if (state.bannerIndex < 0 || state.bannerIndex >= banners.length) state.bannerIndex = 0;
        var slides = '';
        banners.forEach(function (b, i) { slides += bannerSlideHtml(b, i); });
        var arrows = banners.length > 1
            ? '<button class="banner-nav prev" type="button" data-banner-prev aria-label="Предыдущий">‹</button>' +
              '<button class="banner-nav next" type="button" data-banner-next aria-label="Следующий">›</button>'
            : '';
        var dots = '';
        if (banners.length > 1) {
            banners.forEach(function (_, i) {
                dots += '<button class="banner-dot' + (i === state.bannerIndex ? ' active' : '') + '" type="button" data-banner-nav="' + i + '" aria-label="Баннер ' + (i + 1) + '"></button>';
            });
        }
        el.innerHTML = '<div class="banner-track">' + slides + '</div>' + arrows +
            (dots ? '<div class="banner-dots">' + dots + '</div>' : '');
        block.hidden = false;
        recordBannerImpression(banners[state.bannerIndex].id);
        startBannerAutoplay();
    }

    /* ---------- Десерты сегодня (витрина дня) ---------- */
    // Формат даты/времени обновления: «3 декабря, 17:08».
    function formatShowcaseDate(iso) {
        if (!iso) return '';
        var d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        var months = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
        var day = d.getDate();
        var mon = months[d.getMonth()];
        var hh = String(d.getHours()).padStart(2, '0');
        var mm = String(d.getMinutes()).padStart(2, '0');
        return day + ' ' + mon + ', ' + hh + ':' + mm;
    }

    function loadDessertShowcase() {
        return VANILLA_DELIVERY.getDessertShowcase().then(function (res) {
            var sc = (res && res.ok && res.showcase) ? res.showcase : null;
            state.dessertShowcase = (sc && showcasePhotos(sc).length) ? sc : null;
            renderDessertShowcase();
        }).catch(function () {
            state.dessertShowcase = null;
            renderDessertShowcase();
        });
    }

    // Список фотографий витрины (до 4), с учётом старого формата photo_url.
    function showcasePhotos(sc) {
        if (!sc) return [];
        if (Array.isArray(sc.photo_urls)) {
            return sc.photo_urls.filter(function (u) {
                return typeof u === 'string' && u.trim();
            }).slice(0, 4);
        }
        if (typeof sc.photo_url === 'string' && sc.photo_url.trim()) return [sc.photo_url];
        return [];
    }

    // HTML-карточка витрины десертов — сетка из до 4 фотографий.
    function dessertShowcaseCardHtml(sc) {
        var photos = showcasePhotos(sc);
        if (!photos.length) return '';
        var updated = sc.updated_at ? ('Обновлено: ' + esc(formatShowcaseDate(sc.updated_at))) : '';
        var thumbs = '';
        for (var i = 0; i < photos.length; i++) {
            thumbs += '<button class="dss-thumb" type="button" data-dessert-view="' + esc(photos[i]) + '" aria-label="Фото витрины ' + (i + 1) + '">' +
                '<img src="' + esc(photos[i]) + '" alt="Витрина десертов Vanilla ' + (i + 1) + '" loading="lazy">' +
            '</button>';
        }
        return '<div class="dss-wrap">' +
                '<div class="dss-card">' +
                    '<div class="dss-grid">' + thumbs + '</div>' +
                    '<div class="dss-body">' +
                        '<p class="dss-sub">Каждый день свежая витрина Vanilla</p>' +
                        (updated ? '<p class="dss-updated">' + updated + '</p>' : '') +
                        '<div class="dss-actions">' +
                            '<button class="btn btn-gold" type="button" data-dessert-ask>Уточнить наличие</button>' +
                        '</div>' +
                    '</div>' +
                '</div>' +
            '</div>';
    }

    function renderDessertShowcase() {
        var dshow = dessertShowcaseCardHtml(state.dessertShowcase) ||
            '<div class="cart-empty">Фотографии витрины скоро появятся</div>';
        // Открыта категория «Десерты» — перерисовываем меню целиком.
        if (state.menuCategory === 'deserty') { renderMenu(); return; }
        // Открыт аккордеон «Десерты» — точечно обновляем его тело, не сбрасывая прокрутку меню.
        if (state.view === 'menu' && state.accordionOpen && state.accordionOpen.dessert) {
            var body = document.querySelector('#menu .ma-section[data-col="dessert"] .ma-body');
            if (body) body.innerHTML = dshow;
        }
    }

    // Лайтбокс витрины десертов: фото открывается прямо в мини-аппе.
    // Жесты: двойной тап — приблизить/отдалить, щипок двумя пальцами — масштаб,
    // сдвиг одним пальцем (когда фото приближено) — листать/сдвигать.
    var lbScale = 1, lbTx = 0, lbTy = 0;
    var lbPointers = {};
    var lbPinch = null;
    var lbLastDown = 0;
    var lbLastX = 0, lbLastY = 0;

    function lbViewport() { return document.getElementById('dss-lb-viewport'); }
    function lbImg() { return document.getElementById('dss-lb-img'); }

    function dssLightbox() {
        var el = document.getElementById('dss-lightbox');
        if (el) return el;
        el = document.createElement('div');
        el.id = 'dss-lightbox';
        el.className = 'dss-lightbox';
        el.setAttribute('hidden', '');
        el.innerHTML =
            '<div class="dss-lb-backdrop" data-dss-close></div>' +
            '<div class="dss-lb-stage">' +
                '<div class="dss-lb-viewport" id="dss-lb-viewport">' +
                    '<img class="dss-lb-img" id="dss-lb-img" alt="Витрина десертов Vanilla" draggable="false">' +
                '</div>' +
                '<button class="dss-lb-close" type="button" data-dss-close aria-label="Закрыть">&times;</button>' +
            '</div>' +
            '<div class="dss-lb-hint">Двойной тап — приблизить · щипок — масштаб</div>';
        document.body.appendChild(el);
        bindLightboxGestures(el);
        return el;
    }

    function lbApply() {
        // Без «отскока»: не прижимаем фото к краям. Если масштаб вернулся к 1 — центрируем.
        if (lbScale <= 1.001) { lbScale = 1; lbTx = 0; lbTy = 0; }
        lbScale = Math.max(1, Math.min(4, lbScale));
        var img = lbImg();
        if (img) img.style.transform = 'translate3d(' + lbTx + 'px,' + lbTy + 'px,0) scale(' + lbScale + ')';
    }

    function lbResetTransform() {
        lbScale = 1; lbTx = 0; lbTy = 0;
        lbPointers = {}; lbPinch = null;
        lbApply();
    }

    function lbZoomAt(px, py, targetScale) {
        var k = targetScale / lbScale;
        lbTx = px - (px - lbTx) * k;
        lbTy = py - (py - lbTy) * k;
        lbScale = Math.max(1, Math.min(4, targetScale));
        lbApply();
    }

    function bindLightboxGestures(el) {
        var vp = el.querySelector('.dss-lb-viewport');
        if (!vp) return;

        vp.addEventListener('pointerdown', function (e) {
            e.preventDefault();
            try { vp.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            lbPointers[e.pointerId] = { x: e.clientX, y: e.clientY };

            var ids = Object.keys(lbPointers);
            if (ids.length === 1) {
                var now = Date.now();
                if (now - lbLastDown < 300) {
                    // Двойной тап — приблизить или вернуть к обычному виду.
                    var rect = vp.getBoundingClientRect();
                    lbLastDown = 0;
                    lbZoomAt(e.clientX - rect.left, e.clientY - rect.top, lbScale > 1 ? 1 : 2.5);
                } else {
                    lbLastDown = now;
                }
                lbLastX = e.clientX;
                lbLastY = e.clientY;
            }

            if (ids.length === 2) {
                var pts = ids.map(function (k) { return lbPointers[k]; });
                var dx = pts[0].x - pts[1].x;
                var dy = pts[0].y - pts[1].y;
                lbPinch = {
                    dist: Math.max(20, Math.sqrt(dx * dx + dy * dy)),
                    scale: lbScale
                };
            }
        });

        vp.addEventListener('pointermove', function (e) {
            if (!lbPointers[e.pointerId]) return;
            lbPointers[e.pointerId] = { x: e.clientX, y: e.clientY };

            var ids = Object.keys(lbPointers);
            if (ids.length === 2 && lbPinch) {
                var pts = ids.map(function (k) { return lbPointers[k]; });
                var dx = pts[0].x - pts[1].x;
                var dy = pts[0].y - pts[1].y;
                var dist = Math.max(20, Math.sqrt(dx * dx + dy * dy));
                var rect = vp.getBoundingClientRect();
                var px = ((pts[0].x + pts[1].x) / 2) - rect.left;
                var py = ((pts[0].y + pts[1].y) / 2) - rect.top;
                var newScale = Math.max(1, Math.min(4, lbPinch.scale * dist / lbPinch.dist));
                var k = newScale / lbScale;
                lbTx = px - (px - lbTx) * k;
                lbTy = py - (py - lbTy) * k;
                lbScale = newScale;
                lbApply();
                return;
            }

            if (ids.length === 1 && lbScale > 1) {
                lbTx += e.clientX - lbLastX;
                lbTy += e.clientY - lbLastY;
                lbLastX = e.clientX;
                lbLastY = e.clientY;
                lbApply();
            }
        });

        function finish(e) {
            delete lbPointers[e.pointerId];
            if (Object.keys(lbPointers).length < 2) lbPinch = null;
            if (Object.keys(lbPointers).length === 0) lbApply();
        }
        vp.addEventListener('pointerup', finish);
        vp.addEventListener('pointercancel', finish);
    }

    function openDessertShowcase(url) {
        if (!url) return;
        var el = dssLightbox();
        var img = lbImg();
        var vp = lbViewport();
        if (!img || !vp) return;
        img.src = url;
        lbResetTransform();
        el.hidden = false;
        document.body.classList.add('dss-open');
        vp.classList.remove('dss-lb-in');
        void vp.offsetWidth;
        vp.classList.add('dss-lb-in');
    }

    function closeDessertShowcase() {
        var el = document.getElementById('dss-lightbox');
        if (el) el.hidden = true;
        lbResetTransform();
        document.body.classList.remove('dss-open');
    }

    // Открыть фото витрины в полном размере (во встроенном лайтбоксе с зумом).
    function viewDessertShowcase(url) {
        openDessertShowcase(url);
    }

    // Подготовить сообщение сотруднику (без автоматического создания заказа).
    function askDessertAvailability() {
        var sc = state.dessertShowcase;
        var text = 'Здравствуйте! Вопрос по витрине десертов.' +
            (sc && sc.photo_url ? '\nФото витрины: ' + sc.photo_url : '');

        // Копируем заготовку сообщения в буфер (чтобы клиент просто вставил её в чат).
        function openChatLink() {
            var link = 'https://t.me/' + CAFE_TELEGRAM_USERNAME;
            try {
                var tg = (window.Telegram && window.Telegram.WebApp) ? window.Telegram.WebApp : null;
                if (tg && typeof tg.openTelegramLink === 'function') { tg.openTelegramLink(link); }
                else { window.open(link, '_blank'); }
            } catch (e) {
                try { window.open(link, '_blank'); } catch (e2) { /* ignore */ }
            }
        }
        try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                navigator.clipboard.writeText(text).then(function () {
                    openChatLink();
                    toast('Сообщение скопировано — вставьте его в чат', null);
                }).catch(function () {
                    openChatLink();
                    toast('Напишите сотруднику: «Вопрос по витрине десертов»', null);
                });
            } else {
                openChatLink();
                toast('Напишите сотруднику: «Вопрос по витрине десертов»', null);
            }
        } catch (e) {
            openChatLink();
            toast('Напишите сотруднику: «Вопрос по витрине десертов»', null);
        }
    }

    function handleBannerClick(i) {
        var b = state.banners[i];
        if (!b) return;
        // Нажатия считаем всегда (каждый реальный клик).
        VANILLA_DELIVERY.bannerEvent(b.id, 'click').catch(function () { });
        var type = b.action_type || 'promo';
        if (type === 'dish') {
            if (b.action_target && state.dishIndex[b.action_target]) {
                openDish(b.action_target);
            } else {
                showView('menu');
            }
        } else if (type === 'category') {
            var cid = b.action_target || '';
            if (cid && state.catIndex[cid]) {
                selectCategory(cid);
            } else {
                showView('menu');
            }
        } else {
            // 'promo' — просто ведём в меню к акциям/новинкам.
            showView('menu');
        }
    }

    /* ---------- Рендер: меню ---------- */
    // Два главных раздела (как в QR-меню): «Кухня» и «Бар».
    // Вкладки заменены аккордеоном (рендерится в renderMenu) — здесь только сайд-эффекты.
    function renderColumnTabs() {
        var el = document.getElementById('column-tabs');
        if (el) el.hidden = true;
        updateMenuBack();
    }

    // Показываем кнопку «Назад» в шапке меню, когда мы глубже главного уровня аккордеона
    // (открыта категория или идёт поиск) — чтобы возврат был на предыдущий уровень меню.
    function updateMenuBack() {
        var b = document.getElementById('menu-back');
        if (b) b.hidden = !(state.menuCategory || state.menuQuery);
    }

    // Выбор категории (например, с плитки на главной): включает нужный раздел и открывает категорию.
    function selectCategory(cid) {
        var cat = (cid && state.catIndex[cid]) ? state.catIndex[cid] : null;
        state.menuCategory = cat ? cid : null;
        if (cat && cat.column) {
            state.column = cat.column;
            state.accordionOpen[cat.column] = true; // чтобы «Назад» вернул в раскрытый нужный раздел
        }
        state.menuQuery = '';
        var si = document.getElementById('menu-search');
        if (si) si.value = '';
        showView('menu');
        renderColumnTabs();
    }

    function sortDishes(list) {
        return list.sort(function (a, b) {
            var pa = parsePrice(a.price), pb = parsePrice(b.price);
            return state.menuSort === 'asc' ? pa - pb : pb - pa;
        });
    }

    function orderColumnCategories(cats, column) {
        var order = column === 'bar' ? BAR_ORDER : (column === 'dessert' ? DESSERT_ORDER : KITCHEN_ORDER);
        return cats.slice().sort(function (a, b) {
            var ia = order.indexOf(a.id), ib = order.indexOf(b.id);
            if (ia === -1) ia = 1000;
            if (ib === -1) ib = 1000;
            return ia - ib;
        });
    }

    function accordionHtml() {
        var cols = (state.data && state.data.columns && state.data.columns.length)
            ? state.data.columns
            : [{ id: 'kitchen', title: 'Кухня' }, { id: 'bar', title: 'Бар' }, { id: 'dessert', title: 'Десерты' }];
        var all = state.data.categories || [];
        var html = '<div class="menu-accordion">';
        cols.forEach(function (c) {
            var open = !!state.accordionOpen[c.id];
            var colCats = orderColumnCategories(all.filter(function (x) { return x.column === c.id; }), c.id);
            html += '<section class="ma-section' + (open ? ' open' : '') + '" data-col="' + esc(c.id) + '">' +
                '<button class="ma-head" type="button" data-accordion="' + esc(c.id) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
                    '<span class="ma-head-title">' + esc(c.title) + '</span>' +
                    (c.id === 'dessert' ? '' : '<span class="ma-head-count">' + colCats.length + '</span>') +
                    '<span class="ma-arrow">' + CHEVRON_DOWN_SVG + '</span>' +
                '</button>';
            if (open) {
                if (c.id === 'dessert') {
                    // Раздел «Десерты» — сразу показываем витрину фотографий, без промежуточной категории.
                    var dshow = dessertShowcaseCardHtml(state.dessertShowcase);
                    html += '<div class="ma-body">' +
                        (dshow || '<div class="cart-empty">Фотографии витрины скоро появятся</div>') +
                    '</div>';
                } else {
                    html += '<div class="ma-body">';
                    colCats.forEach(function (cat) {
                        var n = (cat.dishes || []).length;
                        html += '<button class="ma-cat" type="button" data-cat="' + esc(cat.id) + '">' +
                            '<span class="ma-cat-title">' + esc(cat.title) + '</span>' +
                            '<span class="ma-cat-count">' + n + '</span>' +
                            '<span class="ma-cat-arrow">' + CHEVRON_RIGHT_SVG + '</span>' +
                        '</button>';
                    });
                    html += '</div>';
                }
                if (c.id === 'bar' || c.id === 'dessert') {
                    html += '<div class="ma-footer">Created by <a href="https://t.me/urnv10" target="_blank" rel="noopener">Urunov</a></div>';
                }
            }
            html += '</section>';
        });

        html += '</div>';
        return html;
    }

    function renderMenu() {
        var el = document.getElementById('menu');
        if (!el) return;
        if (!state.data) { el.innerHTML = skeletonMenuHtml(4); updateMenuBack(); return; }

        var q = state.menuQuery ? state.menuQuery.trim().toLowerCase() : '';

        // 1) Поиск: плоский список блюд по всем разделам.
        if (q) {
            var results = [];
            (state.data.categories || []).forEach(function (c) {
                (c.dishes || []).forEach(function (d) {
                    if (!hasRealPrice(d) || !isAvailable(d)) return;
                    var hay = ((d.name || '') + ' ' + (d.en || '') + ' ' + (c.title || '')).toLowerCase();
                    if (hay.indexOf(q) !== -1) results.push(d);
                });
            });
            results = sortDishes(results);
            var cards = results.map(function (d) { return menuCardHtml(d); }).join('');
            el.innerHTML = cards || '<div class="cart-empty">Ничего не найдено</div>';
            updateMenuBack();
            updateFavButtons();
            updateQtyControls();
            return;
        }

        // 2a) Раздел «Десерты» — витрина фотографий вместо списка блюд.
        if (state.menuCategory === 'deserty') {
            var dcat = state.catIndex[state.menuCategory];
            var dshow = dessertShowcaseCardHtml(state.dessertShowcase);
            el.innerHTML = '<div class="menu-section">' +
                '<div class="menu-section-head"><h2>' + esc(dcat ? dcat.title : 'Десерты') + '</h2></div>' +
                (dshow || '<div class="cart-empty">Фотографии витрины скоро появятся</div>') +
            '</div>';
            updateMenuBack();
            updateFavButtons();
            updateQtyControls();
            return;
        }

        // 2) Открытая категория: список блюд именно этой категории.
        if (state.menuCategory) {
            var cat = state.catIndex[state.menuCategory];
            var dishes = (cat && cat.dishes) ? cat.dishes.slice() : [];
            dishes = dishes.filter(function (d) { return hasRealPrice(d) && isAvailable(d); });
            dishes = sortDishes(dishes);
            var dhtml = dishes.map(function (d) { return menuCardHtml(d, true); }).join('');
            el.innerHTML = '<div class="menu-section">' +
                '<div class="menu-section-head"><h2>' + esc(cat ? cat.title : 'Категория') + '</h2><span class="menu-section-count">' + dishes.length + '</span></div>' +
                '<div class="menu-section-grid">' + (dhtml || '<div class="cart-empty">В этой категории пока нет блюд</div>') + '</div>' +
            '</div>';
            updateMenuBack();
            updateFavButtons();
            updateQtyControls();
            return;
        }

        // 3) Главный уровень: аккордеон «Кухня» / «Бар».
        el.innerHTML = accordionHtml();
        updateMenuBack();
        updateFavButtons();
        updateQtyControls();
    }

    function menuCardHtml(d, hideCat) {
        var off = d.available === false;
        var fav = !!state.favorites[d.id];
        var cat = categoryOfDish(d.id);
        var catTitle = cat ? cat.title : '';
        return '<div class="menu-card' + (off ? ' off' : '') + '" data-dish="' + esc(d.id) + '">' +
            '<div class="mc-photo">' + photoOrPlaceholder(d, '', 52) + (isNewDish(d) ? newBadgeHtml() : '') +
                '<button class="fav-btn' + (fav ? ' active' : '') + '" type="button" data-fav="' + esc(d.id) + '" aria-label="В избранное">' + (fav ? '♥' : '♡') + '</button>' +
            '</div>' +
            '<div class="mc-body">' +
                ((catTitle && !hideCat) ? '<span class="eyebrow mc-cat">' + esc(catTitle) + '</span>' : '') +
                '<h3 class="mc-name">' + esc(d.name) + '</h3>' +
                '<div class="mc-en">' + esc(d.en || '') + '</div>' +
                '<div class="mc-foot">' +
                    '<span class="mc-price">' + esc(d.price) + '</span>' +
                    (off ? '<span class="muted" style="font-size:11px">Нет в наличии</span>' : '<span class="qty-ctrl" data-id="' + esc(d.id) + '">' + qtyHtml(d.id) + '</span>') +
                '</div>' +
            '</div></div>';
    }

    /* ---------- Рендер: поиск ---------- */
    function renderSearch() {
        var q = (document.getElementById('search-input').value || '').trim().toLowerCase();
        var title = document.getElementById('search-title');
        var el = document.getElementById('search-results');
        var html = '';
        if (q) {
            (state.data.categories || []).forEach(function (c) {
                (c.dishes || []).forEach(function (d) {
                    if (!hasRealPrice(d) || !isAvailable(d)) return;
                    var hay = ((d.name || '') + ' ' + (d.en || '') + ' ' + (c.title || '')).toLowerCase();
                    if (hay.indexOf(q) !== -1) html += menuCardHtml(d);
                });
            });
            title.textContent = 'Результаты: ' + q;
        } else {
            title.textContent = 'Введите запрос';
        }
        el.innerHTML = html || '<div class="cart-empty">Ничего не найдено</div>';
        updateFavButtons();
        updateQtyControls();
    }

    /* ---------- Рендер: избранное ---------- */
    function renderFavorites() {
        var el = document.getElementById('favorites-list');
        if (!el) return;
        var ids = Object.keys(state.favorites).filter(function (id) { return state.favorites[id]; });
        var html = '';
        ids.forEach(function (id) {
            var d = state.dishIndex[id];
            if (d) html += menuCardHtml(d);
        });
        el.innerHTML = html || '<div class="cart-empty">В избранном пока пусто.<br>Нажмите ♡ на блюде, чтобы сохранить его.</div>';
        updateFavButtons();
        updateQtyControls();
    }

    /* ---------- Рендер: профиль ---------- */
    function renderProfile() {
        var nm = document.getElementById('profile-name');
        var av = document.getElementById('profile-avatar');
        var ph = document.getElementById('profile-phone');
        var st = document.getElementById('profile-status');
        try {
            var u = (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initDataUnsafe) ? window.Telegram.WebApp.initDataUnsafe.user : null;
            if (u && u.first_name) {
                nm.textContent = u.first_name + (u.last_name ? ' ' + u.last_name : '');
                av.textContent = u.first_name.charAt(0).toUpperCase();
            }
            if (u && u.username) ph.textContent = '@' + u.username;
        } catch (e) { }
        var info = latestMyOrder();
        if (info && info.id) {
            st.innerHTML = '<span class="status-pill" data-status="' + esc(info.status || 'new') + '">' + statusLabel(info.status) + '</span>' +
                '<p style="margin-top:8px">Заказ № ' + esc(info.id.slice(0, 8)) + ' · ' + formatPrice(orderTotal(info)) + '</p>' +
                '<button class="btn btn-ghost btn-sm" type="button" data-order="' + esc(info.id) + '" style="margin-top:10px">Подробнее</button>' +
                '<button class="btn btn-ghost btn-sm" type="button" data-status-refresh style="margin-top:10px;margin-left:8px">Обновить статус</button>' +
                '<button class="btn btn-gold btn-sm" type="button" data-reorder="' + esc(info.id) + '" style="margin-top:10px;margin-left:8px">Повторить</button>';
        } else {
            st.innerHTML = '<p>Заказов пока нет.</p>';
        }
        renderProfileOrders();
        renderProfileContact();
    }

    /* ---------- Профиль: контакт и согласие на рассылку ---------- */
    function renderProfileContact() {
        var ph = document.getElementById('profile-phone-saved');
        var cb = document.getElementById('profile-consent');
        var c = state.me;
        if (ph) ph.textContent = (c && c.phone) ? ('Телефон: ' + c.phone) : 'Телефон не указан';
        if (cb && c) cb.checked = !!c.marketing_consent;
    }
    function refreshMe() {
        return VANILLA_DELIVERY.getMe().then(function (res) {
            if (res && res.ok && res.customer) {
                state.me = res.customer;
                renderProfileContact();
                refreshCartbar();
                if (state.view === 'cart') renderCartPage();
            }
        }).catch(function () { /* офлайн — не трогаем */ });
    }
    function refreshGlobalDiscount() {
        return VANILLA_DELIVERY.getDiscount().then(function (res) {
            if (res && res.ok && res.discount) {
                state.globalDiscount = res.discount;
            } else {
                state.globalDiscount = null;
            }
            refreshCartbar();
            if (state.view === 'cart') renderCartPage();
            if (!document.getElementById('checkout-overlay').hidden) renderOrderSummary();
        }).catch(function () { /* офлайн — не трогаем */ });
    }
    function setConsent(v) {
        return VANILLA_DELIVERY.updateMe({ marketing_consent: v }).then(function (res) {
            if (res && res.ok && res.customer) {
                state.me = res.customer;
                renderProfileContact();
                refreshCartbar();
                if (state.view === 'cart') renderCartPage();
                alertTg('Настройки сохранены');
            } else {
                var cb = document.getElementById('profile-consent');
                if (cb) cb.checked = !v; // откат
                alertTg('Не удалось сохранить настройки');
            }
        }).catch(function () {
            var cb = document.getElementById('profile-consent');
            if (cb) cb.checked = !v;
            alertTg('Не удалось сохранить настройки');
        });
    }
    function shareContact() {
        try {
            var tg = (window.Telegram && window.Telegram.WebApp) ? window.Telegram.WebApp : null;
            if (tg && typeof tg.requestContact === 'function') {
                tg.requestContact(function (ok) {
                    alertTg(ok ? 'Номер телефона будет сохранён автоматически.' : 'Не удалось запросить контакт.');
                });
            } else {
                alertTg('Введите телефон вручную при оформлении заказа.');
            }
        } catch (e) {
            alertTg('Не удалось запросить контакт.');
        }
    }
    // Неблокирующее уведомление: в Telegram — нативный алерт, в браузере — фирменный тост.
    function toast(msg, type) {
        var wrap = document.getElementById('toast-wrap');
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.id = 'toast-wrap';
            wrap.className = 'toast-wrap';
            document.body.appendChild(wrap);
        }
        var t = document.createElement('div');
        t.className = 'toast' + (type ? ' toast-' + type : '');
        t.textContent = msg;
        wrap.appendChild(t);
        requestAnimationFrame(function () { t.classList.add('show'); });
        setTimeout(function () {
            t.classList.remove('show');
            setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 240);
        }, 2600);
    }
    function haptic(type) {
        try {
            var h = (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.HapticFeedback);
            if (!h) return;
            if (type === 'success') h.notificationOccurred('success');
            else if (type === 'error') h.notificationOccurred('error');
            else h.impactOccurred(type || 'light');
        } catch (e) { /* ignore */ }
    }
    function alertTg(msg) {
        var shown = false;
        try {
            if (window.Telegram && window.Telegram.WebApp && typeof window.Telegram.WebApp.showAlert === 'function') {
                window.Telegram.WebApp.showAlert(msg);
                shown = true;
            }
        } catch (e) { /* ignore */ }
        if (!shown) toast(msg);
    }

    function confirmTg(message, cb) {
        var handled = false;
        try {
            if (window.Telegram && window.Telegram.WebApp && typeof window.Telegram.WebApp.showConfirm === 'function') {
                window.Telegram.WebApp.showConfirm(message, function (ok) { cb(!!ok); });
                handled = true;
            }
        } catch (e) { /* ignore */ }
        if (!handled) {
            try { cb(window.confirm(message)); }
            catch (e2) { cb(false); }
        }
    }

    /* ---------- Статус заказа: запрос реального статуса ---------- */
    function refreshStatus() {
        var info = latestMyOrder();
        var st = document.getElementById('profile-status');
        if (!info || !info.id || !st) return;
        var btn = st.querySelector('[data-status-refresh]');
        if (btn) { btn.disabled = true; btn.textContent = 'Проверяем…'; }
        VANILLA_DELIVERY.getOrder(info.id).then(function (res) {
            if (btn) { btn.disabled = false; btn.textContent = 'Обновить статус'; }
            if (res && (res.http === 401 || res.http === 403)) {
                clearOrderIfCached(info.id);
                return;
            }
            if (res && res.ok && res.order) {
                var o = res.order;
                saveLastInfo(orderToInfo(o, lastInfo()));
                renderHomeOrder();
                var pill = st.querySelector('.status-pill');
                if (pill) {
                    pill.textContent = statusLabel(o.status);
                    pill.setAttribute('data-status', o.status || 'new');
                }
                var p = st.querySelector('p');
                if (p) p.textContent = 'Заказ № ' + String(o.id).slice(0, 8) + ' · ' + formatPrice(orderTotal(o));
            } else {
                if (btn) { btn.textContent = 'Не удалось'; setTimeout(function () { if (btn) btn.textContent = 'Обновить статус'; }, 1500); }
            }
        }).catch(function () {
            if (btn) { btn.disabled = false; btn.textContent = 'Не удалось'; setTimeout(function () { if (btn) btn.textContent = 'Обновить статус'; }, 1500); }
        });
    }

    /* ---------- Мои заказы: синхронизация с сервером (только свои) ---------- */
    function fmtShortDate(iso) {
        if (!iso) return '';
        try {
            var d = new Date(iso);
            var dd = String(d.getDate()).padStart(2, '0');
            var mo = String(d.getMonth() + 1).padStart(2, '0');
            var hh = String(d.getHours()).padStart(2, '0');
            var mm = String(d.getMinutes()).padStart(2, '0');
            return dd + '.' + mo + ' · ' + hh + ':' + mm;
        } catch (e) { return ''; }
    }
    function renderProfileOrders() {
        var el = document.getElementById('profile-orders');
        if (!el) return;
        var orders = state.myOrders || [];
        if (!orders.length) {
            el.innerHTML = '<p class="muted">Заказов пока нет.</p>';
            return;
        }
        el.innerHTML = orders.slice(0, 8).map(function (o) {
            return '<button class="porder" type="button" data-order="' + esc(o.id) + '">' +
                '<span class="porder-top">' +
                    '<span class="porder-id">№ ' + esc(String(o.id).slice(0, 8)) + '</span>' +
                    '<span class="status-pill" data-status="' + esc(o.status || 'new') + '">' + statusLabel(o.status) + '</span>' +
                '</span>' +
                '<span class="porder-foot">' +
                    '<span>' + formatPrice(orderTotal(o)) + '</span>' +
                    '<span class="porder-time">' + esc(fmtShortDate(o.created_at)) + '</span>' +
                '</span>' +
            '</button>';
        }).join('');
    }
    function refreshMyOrders() {
        return VANILLA_DELIVERY.myOrders().then(function (res) {
            if (!res || !res.ok || !Array.isArray(res.orders)) return;
            state.myOrders = res.orders;

            var info = lastInfo();
            var active = res.orders.filter(function (o) { return isActiveStatus(o.status); });
            var latest = active[0] || res.orders[0] || null;

            if (latest) {
                var cachedIsMine = !!(info && info.id && res.orders.some(function (o) { return o.id === info.id; }));
                if (!info || !info.id || !cachedIsMine) {
                    // Нет кэша или кэш чужой/устаревший — берём последний СВОЙ заказ.
                    saveLastInfo(orderToInfo(latest, null));
                } else {
                    // Обновляем статус/сумму от сервера, сохраняя локальные позиции при их отсутствии.
                    saveLastInfo(orderToInfo(latest, info));
                }
            } else if (info && info.id) {
                // Сервер не знает этот заказ как мой — чистим, чтобы не показывать чужое.
                try { localStorage.removeItem(LAST_INFO_KEY); } catch (e) { }
            }

            renderHomeOrder();
            renderProfile();
            renderProfileOrders();
        }).catch(function () { /* офлайн — не трогаем кэш */ });
    }

    /* ---------- Заказ: карточка на главной + страница деталей ---------- */
    function isActiveStatus(s) {
        return !s || s === 'new' || s === 'accepted' || s === 'cooking' || s === 'ready' || s === 'delivering';
    }

    function renderHomeOrder() {
        var block = document.getElementById('home-order-block');
        var card = document.getElementById('home-order-card');
        if (!block || !card) return;
        var info = latestMyOrder();
        if (!info || !info.id || !isActiveStatus(info.status)) {
            block.hidden = true;
            return;
        }
        block.hidden = false;
        card.innerHTML =
            '<button class="order-card-btn" type="button" data-order="' + esc(info.id) + '">' +
                '<span class="oc-main">' +
                    '<span class="status-pill" data-status="' + esc(info.status || 'new') + '">' + statusLabel(info.status) + '</span>' +
                    '<span class="oc-title">Заказ № ' + esc(String(info.id).slice(0, 8)) + '</span>' +
                '</span>' +
                '<span class="oc-foot"><span>' + formatPrice(orderTotal(info)) + '</span><span class="oc-more">Подробнее →</span></span>' +
            '</button>' +
            '<button class="btn btn-ghost btn-block" type="button" data-chat="' + esc(info.id) + '" style="margin-top:10px">Написать администратору</button>';
    }

    function renderOrderDetail(order, cached) {
        var el = document.getElementById('order-detail');
        if (!el) return;
        var items = (order && Array.isArray(order.items)) ? order.items
            : ((cached && Array.isArray(cached.items)) ? cached.items : null);
        var id = (order && order.id) || (cached && cached.id) || '';
        var status = (order && order.status) || (cached && cached.status) || 'new';
        var total = (order && typeof order.total !== 'undefined') ? Number(order.total)
            : ((cached && typeof cached.total !== 'undefined') ? Number(cached.total) : 0);
        var deliveryFee = (order && order.delivery_fee != null) ? Number(order.delivery_fee)
            : ((cached && cached.delivery_fee != null) ? Number(cached.delivery_fee) : 0);
        var name = (order && (order.customer_name || order.contact_name)) || (cached && (cached.customer_name || cached.contact_name)) || '';
        var phone = (order && (order.customer_phone || order.contact_phone)) || (cached && (cached.customer_phone || cached.contact_phone)) || '';
        var dtype = (order && order.delivery_type) || (cached && cached.delivery_type) || '';
        var pay = (order && order.payment_method) || (cached && cached.payment_method) || '';
        var bank = (order && order.bank) || (cached && cached.bank) || '';
        var address = (order && order.address != null) ? order.address : (cached && cached.address != null ? cached.address : '');
        var comment = (order && order.comment != null) ? order.comment : (cached && cached.comment != null ? cached.comment : '');

        var html = '<div class="order-hero">' +
            '<span class="eyebrow">Vanilla Delivery</span>' +
            '<h2>Заказ № ' + esc(String(id).slice(0, 8)) + '</h2>' +
            '<span class="status-pill" data-status="' + esc(status) + '">' + statusLabel(status) + '</span>' +
        '</div>';
        html += '<div class="order-meta">';
        if (name) html += '<div class="om-row"><span>Имя</span><b>' + esc(name) + '</b></div>';
        if (phone) html += '<div class="om-row"><span>Телефон</span><b>' + esc(phone) + '</b></div>';
        html += '<div class="om-row"><span>Получение</span><b>' + (dtype ? (dtype === 'pickup' ? 'Самовывоз' : 'Доставка') : '—') + '</b></div>';
        if (dtype === 'delivery' && address) html += '<div class="om-row"><span>Адрес</span><b>' + esc(address) + '</b></div>';
        if (dtype === 'delivery' && deliveryFee > 0) html += '<div class="om-row"><span>Доставка</span><b>' + formatPrice(deliveryFee) + '</b></div>';
        html += '<div class="om-row"><span>Оплата</span><b>' + (pay ? (pay === 'transfer' ? 'Перевод' : 'Наличные') : '—') + '</b></div>';
        if (pay === 'transfer' && bank) html += '<div class="om-row"><span>Банк</span><b>' + esc(bank) + '</b></div>';
        if (comment) html += '<div class="om-row"><span>Комментарий</span><b>' + esc(comment) + '</b></div>';
        html += '</div>';
        html += '<div class="order-items">';
        if (items && items.length) {
            items.forEach(function (it) {
                var d = state.dishIndex[it.dish_id] || {};
                html += '<div class="order-item">' +
                    '<div class="oi-photo">' + photoOrPlaceholder(d, '', 16) + '</div>' +
                    '<div class="oi-info"><div class="oi-name">' + esc(it.name || d.name || '') + '</div>' +
                    '<div class="oi-qty">' + (Number(it.qty) || 1) + ' × ' + formatPrice(it.price) + '</div></div>' +
                    '<div class="oi-sum">' + formatPrice((Number(it.qty) || 1) * (Number(it.price) || 0)) + '</div>' +
                '</div>';
            });
        } else {
            html += '<div class="cart-empty">Состав заказа недоступен.</div>';
        }
        html += '</div>';
        html += '<div class="order-total"><span>Итого</span><span>' + formatPrice(total + deliveryFee) + '</span></div>';
        html += '<button class="btn btn-gold btn-block" type="button" data-reorder="' + esc(id) + '" style="margin-top:14px">Повторить заказ</button>';
        html += '<button class="btn btn-ghost btn-block" type="button" data-status-refresh="' + esc(id) + '" style="margin-top:14px">Обновить статус</button>';
        html += '<button class="btn btn-primary btn-block" type="button" data-chat="' + esc(id) + '" style="margin-top:14px">Написать администратору</button>';
        if (status === 'new') {
            html += '<button class="btn btn-ghost btn-block" type="button" data-edit-order="' + esc(id) + '" style="margin-top:14px">Изменить заказ</button>';
            html += '<button class="btn btn-danger btn-block" type="button" data-cancel-order="' + esc(id) + '" style="margin-top:10px">Отменить заказ</button>';
        }
        if (status === 'done') {
            var reviewed = (state.myReviews || []).some(function (r) { return r.order_id === id; });
            if (reviewed) {
                html += '<div class="note" style="margin-top:14px">Вы уже оставили отзыв на этот заказ. Спасибо!</div>';
            } else {
                html += '<button class="btn btn-gold btn-block" type="button" data-review-order="' + esc(id) + '" style="margin-top:14px">Оставить отзыв</button>';
            }
        }
        el.innerHTML = html;
    }

    function showOrderError(message, id) {
        var el = document.getElementById('order-detail');
        if (!el) return;
        el.innerHTML = '<div class="cart-empty">' + esc(message) + '</div>' +
            '<button class="btn btn-ghost btn-block" type="button" data-order="' + esc(id) + '" style="margin-top:6px">Повторить</button>';
    }

    function showOrderWarn(message) {
        var el = document.getElementById('order-detail');
        if (!el) return;
        var warn = document.createElement('div');
        warn.className = 'order-warn';
        warn.textContent = message;
        el.insertBefore(warn, el.firstChild);
    }

    // Очистить локальный кэш заказа, если он не принадлежит текущему пользователю.
    function clearOrderIfCached(id) {
        var info = lastInfo();
        if (info && info.id === id) {
            try { localStorage.removeItem(LAST_INFO_KEY); } catch (e) { }
            renderHomeOrder();
            renderProfile();
        }
    }

    // Сервер ответил, что заказ чужой/недоступен (401/403) — не показываем чужие данные.
    function handleOrderAuthError(id) {
        clearOrderIfCached(id);
        showOrderError('Этот заказ недоступен для вашего аккаунта.<br>Если вы только что оформили заказ — откройте его по кнопке «Ваш заказ» из Telegram.', id);
    }

    /* ---------- Автообновление статуса на странице заказа ---------- */
    var orderPollTimer = null;
    function stopOrderPolling() {
        if (orderPollTimer) { clearInterval(orderPollTimer); orderPollTimer = null; }
    }
    function pollOrderStatus(id) {
        VANILLA_DELIVERY.getOrder(id).then(function (res) {
            if (res && (res.http === 401 || res.http === 403)) {
                // Заказ больше не принадлежит пользователю — останавливаем опрос.
                stopOrderPolling();
                handleOrderAuthError(id);
                return;
            }
            if (!res || !res.ok || !res.order) return;
            var o = res.order;
            var info = lastInfo();
            var prevStatus = info && info.status;
            saveLastInfo(orderToInfo(o, (info && info.id === id) ? info : null));
            renderHomeOrder();
            var pill = document.querySelector('#view-order .status-pill');
            if (pill) {
                pill.textContent = statusLabel(o.status);
                pill.setAttribute('data-status', o.status || 'new');
            }
            if (prevStatus && prevStatus !== o.status && window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.HapticFeedback) {
                try { window.Telegram.WebApp.HapticFeedback.notificationOccurred('success'); } catch (e) { }
            }
        }).catch(function () { });
    }

    function openOrder(id) {
        if (!id) return;
        stopOrderPolling();
        showView('order');
        orderPollTimer = setInterval(function () { pollOrderStatus(id); }, 8000);
        var el = document.getElementById('order-detail');
        if (el) el.innerHTML = '<div class="state"><div class="spinner"></div>Загружаем заказ…</div>';
        var cached = lastInfo();
        var hasCached = !!(cached && cached.id === id);
        if (hasCached) renderOrderDetail(null, cached);
        VANILLA_DELIVERY.getOrder(id).then(function (res) {
            if (res && res.ok && res.order) {
                var o = res.order;
                var merged = orderToInfo(o, hasCached ? cached : null);
                renderOrderDetail(merged, null);
                saveLastInfo(merged);
                renderHomeOrder();
            } else if (res && (res.http === 401 || res.http === 403)) {
                handleOrderAuthError(id);
            } else if (hasCached) {
                renderOrderDetail(null, cached);
                showOrderWarn('Не удалось обновить заказ. Показаны последние данные.');
            } else {
                showOrderError('Заказ не найден или недоступен.', id);
            }
        }).catch(function () {
            if (hasCached) {
                renderOrderDetail(null, cached);
                showOrderWarn('Нет соединения. Показаны последние данные.');
            } else {
                showOrderError('Не удалось загрузить заказ. Проверьте соединение.', id);
            }
        });
    }

    // Открыть чат с администратором по конкретному заказу.
    function openChat(id) {
        if (!id) return;
        state.chatReturnView = (state.view === 'chat') ? (state.chatReturnView || 'home') : state.view;
        state.chatReturnOrderId = id;
        state.currentOrderId = id;
        showView('chat');
        tgBackButton('show', closeChat);
        if (window.VANILLA_CHAT && typeof window.VANILLA_CHAT.open === 'function') {
            window.VANILLA_CHAT.open(id);
        }
    }

    // Закрыть чат и вернуться туда, откуда пришли.
    function closeChat() {
        tgBackButton('hide');
        if (window.VANILLA_CHAT && typeof window.VANILLA_CHAT.close === 'function') {
            window.VANILLA_CHAT.close();
        }
        var back = state.chatReturnView || 'home';
        state.currentOrderId = '';
        showView(back);
        if (back === 'home') renderHomeOrder();
    }

    // Повторить заказ: кладём позиции из предыдущего заказа обратно в корзину.
    function reorderOrder(id) {
        var o = null;
        (state.myOrders || []).forEach(function (x) { if (String(x.id) === String(id)) o = x; });
        if (!o || !Array.isArray(o.items) || !o.items.length) {
            alertTg('Состав этого заказа недоступен.');
            return;
        }
        var added = 0, skipped = 0;
        o.items.forEach(function (it) {
            var did = it.dish_id;
            var d = did ? state.dishIndex[did] : null;
            if (!d || !isAvailable(d)) { skipped++; return; }
            state.cart[did] = (state.cart[did] || 0) + (Number(it.qty) || 1);
            added++;
        });
        if (!added) {
            alertTg('Эти блюда сейчас недоступны.');
            return;
        }
        saveCart();
        refreshCartbar(cartCount(), cartTotalFinal());
        updateQtyControls();
        openCart();
        if (skipped) alertTg('Повторено блюд: ' + added + '. Недоступные пропущены: ' + skipped + '.');
    }

    function refreshOrderStatus(id) {
        var el = document.getElementById('order-detail');
        if (!el || !id) return;
        var btn = el.querySelector('[data-status-refresh="' + id + '"]');
        if (btn) { btn.disabled = true; btn.textContent = 'Проверяем…'; }
        VANILLA_DELIVERY.getOrder(id).then(function (res) {
            if (btn) { btn.disabled = false; btn.textContent = 'Обновить статус'; }
            if (res && (res.http === 401 || res.http === 403)) {
                stopOrderPolling();
                handleOrderAuthError(id);
                return;
            }
            if (res && res.ok && res.order) {
                var o = res.order;
                var info = lastInfo();
                var merged = orderToInfo(o, (info && info.id === id) ? info : null);
                saveLastInfo(merged);
                renderOrderDetail(merged, null);
                renderHomeOrder();
            } else {
                if (btn) { btn.textContent = 'Не удалось'; setTimeout(function () { if (btn) btn.textContent = 'Обновить статус'; }, 1500); }
            }
        }).catch(function () {
            if (btn) { btn.disabled = false; btn.textContent = 'Не удалось'; setTimeout(function () { if (btn) btn.textContent = 'Обновить статус'; }, 1500); }
        });
    }

    /* ---------- Клиент: отмена и редактирование заказа ---------- */
    function orderActionError(res) {
        var e = (res && res.error) || '';
        if (res && (res.http === 401)) return 'Требуется авторизация — откройте приложение из Telegram.';
        if (res && (res.http === 403)) return 'Заказ вам недоступен.';
        if (res && (res.http === 409)) return e || 'Заказ уже в работе, действие недоступно.';
        if (e === 'Order not found') return 'Заказ не найден.';
        if (e === 'Invalid action') return 'Недопустимое действие.';
        if (e === 'Dish not found in menu') return 'Блюдо не найдено в меню.';
        if (e === 'Item not found in order') return 'Позиция не найдена в заказе.';
        return e || 'Не удалось выполнить действие. Попробуйте ещё раз.';
    }

    function confirmCancelOrder(id) {
        if (!id) return;
        confirmTg('Отменить этот заказ? Действие нельзя будет отменить.', function (ok) {
            if (ok) doCancelOrder(id);
        });
    }

    function doCancelOrder(id) {
        if (!id) return;
        var btn = document.querySelector('[data-cancel-order="' + id + '"]');
        if (btn) { btn.disabled = true; btn.textContent = 'Отменяем…'; }
        VANILLA_DELIVERY.cancelOrder(id).then(function (res) {
            if (res && res.ok) {
                stopOrderPolling();
                // Обновляем список заказов (для профиля и карточки на главной).
                refreshMyOrders();
                // Перечитываем заказ, чтобы локальный кэш и статус совпали с сервером.
                VANILLA_DELIVERY.getOrder(id).then(function (r) {
                    if (r && r.ok && r.order) {
                        var info = lastInfo();
                        var merged = orderToInfo(r.order, (info && info.id === id) ? info : null);
                        saveLastInfo(merged);
                        renderOrderDetail(merged, null);
                        renderHomeOrder();
                        renderProfile();
                    } else {
                        if (btn) { btn.disabled = false; btn.textContent = 'Отменить заказ'; }
                        toast('Заказ отменён', 'ok');
                        refreshOrderStatus(id);
                    }
                }).catch(function () {
                    if (btn) { btn.disabled = false; btn.textContent = 'Отменить заказ'; }
                    toast('Заказ отменён', 'ok');
                    refreshOrderStatus(id);
                });
            } else {
                if (btn) { btn.disabled = false; btn.textContent = 'Отменить заказ'; }
                if (res && (res.http === 401 || res.http === 403)) {
                    handleOrderAuthError(id);
                } else {
                    alertTg(orderActionError(res));
                }
            }
        }).catch(function () {
            if (btn) { btn.disabled = false; btn.textContent = 'Отменить заказ'; }
            alertTg('Нет соединения. Не удалось отменить заказ.');
        });
    }

    function openEditOrder(id) {
        if (!id) return;
        state.editOrderId = id;
        state.editOrderData = null;
        state.editOrderBusy = false;
        var modal = document.getElementById('client-edit-overlay');
        if (modal) modal.hidden = false;
        var list = document.getElementById('client-edit-items');
        if (list) list.innerHTML = '<div class="state"><div class="spinner"></div>Загружаем состав…</div>';
        var comment = document.getElementById('client-edit-comment');
        if (comment) comment.value = '';
        var save = document.getElementById('client-edit-save-comment');
        if (save) save.disabled = true;

        VANILLA_DELIVERY.getOrder(id).then(function (res) {
            if (res && (res.http === 401 || res.http === 403)) {
                closeEditOrder();
                handleOrderAuthError(id);
                return;
            }
            if (res && res.ok && res.order) {
                state.editOrderData = res.order;
                var comment = document.getElementById('client-edit-comment');
                if (comment) comment.value = res.order.comment || '';
                renderClientEditModal();
            } else {
                var list = document.getElementById('client-edit-items');
                if (list) list.innerHTML = '<div class="cart-empty">Не удалось загрузить состав заказа.</div>';
            }
        }).catch(function () {
            var list = document.getElementById('client-edit-items');
            if (list) list.innerHTML = '<div class="cart-empty">Нет соединения. Проверьте сеть.</div>';
        });
    }

    function closeEditOrder() {
        state.editOrderId = null;
        state.editOrderData = null;
        state.editOrderBusy = false;
        var modal = document.getElementById('client-edit-overlay');
        if (modal) modal.hidden = true;
    }

    function renderClientEditModal() {
        var list = document.getElementById('client-edit-items');
        var save = document.getElementById('client-edit-save-comment');
        if (!list) return;
        var o = state.editOrderData;
        if (!o) { list.innerHTML = ''; if (save) save.disabled = true; return; }
        var items = Array.isArray(o.items) ? o.items : [];
        var editable = o.status === 'new';
        if (!items.length) {
            list.innerHTML = '<div class="cart-empty">Состав заказа пуст.</div>';
            if (save) save.disabled = !editable;
            return;
        }
        var html = '';
        items.forEach(function (it) {
            var qty = Number(it.qty) || 1;
            html += '<div class="ce-item" data-ce-item="' + esc(it.id || '') + '">' +
                '<div class="ce-info"><div class="ce-name">' + esc(it.name || 'Блюдо') + '</div>' +
                '<div class="ce-price">' + formatPrice((Number(it.price) || 0) * qty) + '</div></div>' +
                (editable
                    ? '<div class="ce-actions">' +
                        '<span class="ce-qty">' +
                            '<button type="button" class="ce-qty-btn" data-oe-minus="' + esc(it.id || '') + '" aria-label="Уменьшить">−</button>' +
                            '<b>' + qty + '</b>' +
                            '<button type="button" class="ce-qty-btn" data-oe-plus="' + esc(it.id || '') + '" aria-label="Увеличить">+</button>' +
                        '</span>' +
                        '<button type="button" class="ce-remove" data-oe-remove="' + esc(it.id || '') + '" aria-label="Удалить">✕</button>' +
                      '</div>'
                    : '<div class="ce-locked">' + qty + ' шт</div>') +
            '</div>';
        });
        list.innerHTML = html;
        if (save) save.disabled = !editable;
    }

    function syncEditOrder() {
        if (!state.editOrderId) return Promise.resolve();
        return VANILLA_DELIVERY.getOrder(state.editOrderId).then(function (res) {
            if (res && res.ok && res.order) {
                var o = res.order;
                state.editOrderData = o;
                var info = lastInfo();
                var merged = orderToInfo(o, (info && info.id === o.id) ? info : null);
                saveLastInfo(merged);
                renderOrderDetail(merged, null);
                renderHomeOrder();
                renderClientEditModal();
                refreshMyOrders();
            } else if (res && (res.http === 401 || res.http === 403)) {
                closeEditOrder();
                handleOrderAuthError(state.editOrderId);
            } else {
                renderClientEditModal();
            }
        }).catch(function () {
            renderClientEditModal();
        });
    }

    function clientEditQty(itemId, delta) {
        if (!state.editOrderId || !itemId || state.editOrderBusy) return;
        var o = state.editOrderData;
        if (!o || o.status !== 'new') return;
        var it = (o.items || []).filter(function (x) { return String(x.id) === String(itemId); })[0];
        if (!it) return;
        var next = Math.max(1, (Number(it.qty) || 1) + delta);
        if (next === (Number(it.qty) || 1)) return;
        state.editOrderBusy = true;
        VANILLA_DELIVERY.editOrder(state.editOrderId, { action: 'change_qty', item_id: itemId, qty: next }).then(function (res) {
            state.editOrderBusy = false;
            if (res && res.ok) {
                syncEditOrder();
            } else {
                alertTg(orderActionError(res));
                syncEditOrder();
            }
        }).catch(function () {
            state.editOrderBusy = false;
            alertTg('Нет соединения. Не удалось изменить количество.');
        });
    }

    function clientEditRemove(itemId) {
        if (!state.editOrderId || !itemId || state.editOrderBusy) return;
        var o = state.editOrderData;
        if (!o || o.status !== 'new') return;
        var it = (o.items || []).filter(function (x) { return String(x.id) === String(itemId); })[0];
        if (!it) return;
        confirmTg('Убрать «' + (it.name || 'блюдо') + '» из заказа?', function (ok) {
            if (!ok) return;
            state.editOrderBusy = true;
            VANILLA_DELIVERY.editOrder(state.editOrderId, { action: 'remove_item', item_id: itemId }).then(function (res) {
                state.editOrderBusy = false;
                if (res && res.ok) {
                    syncEditOrder();
                } else {
                    alertTg(orderActionError(res));
                    syncEditOrder();
                }
            }).catch(function () {
                state.editOrderBusy = false;
                alertTg('Нет соединения. Не удалось удалить позицию.');
            });
        });
    }

    function clientEditSaveComment() {
        if (!state.editOrderId || state.editOrderBusy) return;
        var o = state.editOrderData;
        if (!o || o.status !== 'new') return;
        var comment = document.getElementById('client-edit-comment');
        var text = comment ? comment.value.trim() : '';
        state.editOrderBusy = true;
        VANILLA_DELIVERY.editOrder(state.editOrderId, { action: 'change_comment', comment: text }).then(function (res) {
            state.editOrderBusy = false;
            if (res && res.ok) {
                toast('Комментарий сохранён', 'ok');
                syncEditOrder();
            } else {
                alertTg(orderActionError(res));
                syncEditOrder();
            }
        }).catch(function () {
            state.editOrderBusy = false;
            alertTg('Нет соединения. Не удалось сохранить комментарий.');
        });
    }

    /* ---------- Блюдо: детальная страница ---------- */
    function categoryOfDish(id) {
        var cats = (state.data && state.data.categories) || [];
        for (var i = 0; i < cats.length; i++) {
            var dishes = cats[i].dishes || [];
            for (var j = 0; j < dishes.length; j++) {
                if (dishes[j].id === id) return cats[i];
            }
        }
        return null;
    }

    function tgBackButton(action, handler) {
        try {
            var btn = (window.Telegram && window.Telegram.WebApp) ? window.Telegram.WebApp.BackButton : null;
            if (!btn) return;
            if (action === 'show') { btn.show(); if (handler) btn.onClick(handler); }
            else if (action === 'hide') { btn.hide(); }
        } catch (e) { }
    }

    function openDish(id) {
        var d = state.dishIndex[id];
        if (!d) return;
        var box = document.getElementById('dish-content');
        var off = d.available === false;
        var fav = !!state.favorites[id];
        var cat = categoryOfDish(id);
        var catTitle = cat ? cat.title : '';
        box.innerHTML =
            '<div class="dish-detail-photo">' + photoOrPlaceholder(d, '', 60) +
                '<button class="dish-close-fab" type="button" data-close-dish aria-label="Закрыть">✕</button>' +
            '</div>' +
            '<div class="dish-detail-body">' +
                '<span class="eyebrow">' + esc(catTitle) + '</span>' +
                '<div class="dd-title-row">' +
                    '<h2>' + esc(d.name) + '</h2>' +
                    '<button class="btn btn-ghost fav-btn' + (fav ? ' active' : '') + '" type="button" data-fav="' + esc(id) + '" aria-label="В избранное">' + (fav ? '♥' : '♡') + '</button>' +
                '</div>' +
                '<div class="dd-en">' + esc(d.en || '') + '</div>' +
                (d.desc ? '<div class="dd-desc">' + esc(d.desc) + '</div>' : '') +
                '<div class="dd-price">' + esc(d.price) + '</div>' +
                '<div class="dd-actions">' +
                    (off ? '<div class="dd-unavailable">Нет в наличии</div>' : '<span class="qty-ctrl" data-id="' + esc(id) + '">' + qtyHtml(id) + '</span>') +
                '</div>' +
            '</div>';
        document.getElementById('dish-overlay').hidden = false;
        updateFavButtons();
        updateQtyControls();
        tgBackButton('show', closeDish);
    }

    function closeDish() {
        var ov = document.getElementById('dish-overlay');
        tgBackButton('hide');
        if (window.VANILLA_MOTION) window.VANILLA_MOTION.closeSheet(ov);
        else ov.hidden = true;
    }

    /* ---------- Корзина: отдельная страница ---------- */
    function renderCartRecs() {
        var el = document.getElementById('cart-recs');
        if (!el) return;
        if (!cartCount()) { el.innerHTML = ''; return; }
        var inCart = {};
        Object.keys(state.cart).forEach(function (id) { inCart[id] = true; });
        var pool = [];
        var seen = {};
        var lists = [CURATED.popular, CURATED.hits, CURATED.desserts, CURATED.coffee];
        lists.forEach(function (ids) {
            ids.forEach(function (id) {
                if (!seen[id]) { seen[id] = true; pool.push(id); }
            });
        });
        (state.data.categories || []).forEach(function (c) {
            (c.dishes || []).forEach(function (d) {
                if (!seen[d.id]) { seen[d.id] = true; pool.push(d.id); }
            });
        });
        var recs = [];
        for (var i = 0; i < pool.length && recs.length < 6; i++) {
            var d = state.dishIndex[pool[i]];
            if (d && hasRealPrice(d) && d.available !== false && !inCart[d.id]) recs.push(d);
        }
        if (!recs.length) { el.innerHTML = ''; return; }
        var html = '<div class="block-head"><h2>Хотите что-то ещё?</h2></div><div class="recs-hscroll">';
        recs.forEach(function (d) { html += dishCardHtml(d); });
        html += '</div>';
        el.innerHTML = html;
        updateQtyControls();
    }

    function renderCartPage() {
        var box = document.getElementById('cart-items');
        var items = cartItems();
        var html = '';
        if (!items.length) {
            html = '<div class="cart-empty">Корзина пуста.<br>Добавьте блюда из меню.</div>' +
                '<button class="btn btn-gold btn-block" type="button" data-view="menu" style="margin-top:14px">Перейти в меню</button>';
        } else {
            items.forEach(function (it) {
                var d = state.dishIndex[it.dish_id] || {};
                html += '<div class="cart-item" data-id="' + esc(it.dish_id) + '">' +
                    '<div class="ci-photo">' + photoOrPlaceholder(d, '', 18) + '</div>' +
                    '<div class="ci-info"><div class="ci-name">' + esc(it.name) + '</div>' +
                    '<div class="ci-price">' + formatPrice(it.price) + '</div></div>' +
                    '<div class="qty-ctrl" data-id="' + esc(it.dish_id) + '">' + qtyHtml(it.dish_id) + '</div>' +
                    '<button class="ci-remove" type="button" data-act="remove" data-id="' + esc(it.dish_id) + '" aria-label="Удалить">✕</button>' +
                    '</div>';
            });
        }
        box.innerHTML = html;
        document.getElementById('cart-sum-total').textContent = formatPrice(cartTotalFinal());
        var cd = document.getElementById('cart-discount');
        if (cd) {
            var pct = discountPct();
            if (pct > 0) {
                cd.hidden = false;
                cd.textContent = 'Скидка ' + pct + '%: −' + formatPrice(discountAmount());
            } else {
                cd.hidden = true;
            }
        }
        document.getElementById('checkout-btn').disabled = !items.length;
        document.getElementById('checkout-btn').style.opacity = items.length ? '1' : '0.45';
        var pc = document.getElementById('cart-page-count');
        if (pc) pc.textContent = cartCount();
        updateQtyControls();
        renderCartRecs();
    }

    function openCart() {
        state.prevView = (state.view === 'cart') ? state.prevView : state.view;
        showView('cart');
    }
    function closeCart() {
        showView(state.prevView || 'menu');
    }

    /* ---------- Оформление ---------- */
    function renderOrderSummary() {
        var el = document.getElementById('order-summary');
        var items = cartItems();
        var html = '';
        items.forEach(function (it) {
            html += '<div class="os-row"><span>' + esc(it.name) + ' × ' + it.qty + '</span><span>' + formatPrice(it.price * it.qty) + '</span></div>';
        });
        var pct = discountPct();
        if (pct > 0) {
            html += '<div class="os-row os-discount"><span>Скидка ' + pct + '%</span><span>−' + formatPrice(discountAmount()) + '</span></div>';
        }
        html += '<div class="os-row os-total"><span>Итого</span><span>' + formatPrice(cartTotalFinal()) + '</span></div>';
        el.innerHTML = html;
    }

    function openCheckout() {
        document.getElementById('checkout-overlay').hidden = false;
        document.getElementById('checkout-result').hidden = true;
        document.getElementById('checkout-form').hidden = false;
        // Токен идемпотентности генерируем один раз на оформление. Если предыдущая
        // попытка упала на сетевом сбое, сохраняем старый токен — сервер вернёт уже
        // созданный заказ вместо дубля (см. create-order: client_token).
        if (!state.clientToken) state.clientToken = genId();
        state.submitting = false;
        var sb = document.getElementById('submit-order');
        if (sb) { sb.disabled = false; sb.textContent = 'Отправить заказ'; }
        renderOrderSummary();
        applyTypeUI();
        applyBankUI();
    }
    function closeCheckout() {
        if (state.submitting) return;  // не закрываем форму во время отправки
        var ov = document.getElementById('checkout-overlay');
        if (window.VANILLA_MOTION) window.VANILLA_MOTION.closeSheet(ov);
        else ov.hidden = true;
    }

    function applyTypeUI() {
        var isDelivery = state.deliveryType === 'delivery';
        document.getElementById('field-address').style.display = isDelivery ? '' : 'none';
        document.getElementById('pickup-note').hidden = isDelivery;
    }
    function setSeg(segId, value) {
        var seg = document.getElementById(segId);
        Array.prototype.forEach.call(seg.querySelectorAll('.seg-btn'), function (b) {
            b.classList.toggle('active', b.getAttribute('data-val') === value);
        });
    }

    /* ---------- Банки для перевода ---------- */
    function renderBankList() {
        var el = document.getElementById('bank-list');
        if (!el) return;
        if (!state.banks || !state.banks.length) {
            el.innerHTML = '<div class="bank-empty">Банки временно недоступны.</div>';
            return;
        }
        el.innerHTML = state.banks.map(function (b) {
            var active = state.selectedBank && state.selectedBank.id === b.id;
            return '<button type="button" class="bank-opt' + (active ? ' active' : '') + '" data-bank-id="' + esc(b.id) + '">' +
                '<span class="b-dot"></span><span>' + esc(b.name) + '</span></button>';
        }).join('');
        renderBankDetails();
    }
    function renderBankDetails() {
        var el = document.getElementById('bank-details');
        if (!el) return;
        var b = state.selectedBank;
        if (!b) { el.hidden = true; el.innerHTML = ''; return; }
        el.hidden = false;
        var html = '<h4>Реквизиты для перевода</h4>';
        html += b.requisites ? ('<p class="bd-req">' + esc(b.requisites) + '</p>') : '<p class="bd-req muted">Реквизиты уточняются</p>';
        if (b.instructions) html += '<h4>Инструкция</h4><p class="bd-inst">' + esc(b.instructions) + '</p>';
        el.innerHTML = html;
    }
    function applyBankUI() {
        var isTransfer = state.paymentMethod === 'transfer';
        var field = document.getElementById('field-bank');
        if (field) field.hidden = !isTransfer;
        if (isTransfer) renderBankList();
    }
    function selectBank(id) {
        var b = null;
        (state.banks || []).forEach(function (x) { if (x.id === id) b = x; });
        state.selectedBank = b;
        renderBankList();
    }

    function validate() {
        var ok = true, firstBad = null;
        function mark(input, bad) {
            input.classList.toggle('invalid', bad);
            if (bad && !firstBad) firstBad = input;
            if (bad) ok = false;
        }
        var phone = document.getElementById('co-phone');
        var phoneVal = phone.value.trim();
        mark(phone, phoneVal.replace(/\D/g, '').length < 7);
        var name = document.getElementById('co-name');
        if (name) mark(name, name.value.trim().length < 2);
        if (state.deliveryType === 'delivery') {
            var addr = document.getElementById('co-address');
            mark(addr, addr.value.trim().length < 3);
        }
        if (firstBad) firstBad.focus();
        return ok;
    }

    function buildOrder() {
        var name = document.getElementById('co-name').value.trim();
        var phone = document.getElementById('co-phone').value.trim();
        var addr = state.deliveryType === 'delivery' ? document.getElementById('co-address').value.trim() : '';
        var comment = document.getElementById('co-comment').value.trim();
        var pct = discountPct();
        if (pct > 0) {
            var discountNote = 'Скидка ' + pct + '% (−' + formatPrice(discountAmount()) + ')';
            comment = comment ? comment + ' | ' + discountNote : discountNote;
        }
        return {
            delivery_type: state.deliveryType,
            address: addr,
            customer_name: name,
            customer_phone: phone,
            comment: comment,
            payment_method: state.paymentMethod,
            bank: state.selectedBank ? state.selectedBank.name : null,
            marketing_consent: !!(document.getElementById('co-consent') && document.getElementById('co-consent').checked),
            total: cartTotalFinal(),
            items: cartItems(),
            client_token: state.clientToken || genId()
        };
    }

    /* ---------- Результат ---------- */
    function showSuccess(result) {
        var id = (result && result.order_id) ? result.order_id : '';
        var items = cartItems();
        var name = (document.getElementById('co-name').value || '').trim();
        var phone = (document.getElementById('co-phone').value || '').trim();
        var address = state.deliveryType === 'delivery' ? (document.getElementById('co-address').value || '').trim() : '';
        var comment = (document.getElementById('co-comment').value || '').trim();
        document.getElementById('success-order-id').textContent = id ? ('№ ' + id.slice(0, 8)) : '';
        document.getElementById('success-detail').textContent =
            'Мы свяжемся с вами для подтверждения. Доставка по Худжанду, стоимость уточнит сотрудник.';
        document.getElementById('success-overlay').hidden = false;
        saveLastInfo({
            id: id, status: 'new', total: cartTotal(), items: items, time: Date.now(),
            customer_name: name, customer_phone: phone, delivery_type: state.deliveryType,
            payment_method: state.paymentMethod, bank: state.selectedBank ? state.selectedBank.name : null,
            address: address, comment: comment
        });
    }

    function showResult(result) {
        if (result && result.ok) {
            haptic('success');
            closeCheckout();
            showSuccess(result);
            state.clientToken = null;
            state.cart = {};
            saveCart();
            refreshCartbar();
            renderMenu();
            renderHome();
            renderHomeOrder();
            refreshMyOrders();
        } else {
            var form = document.getElementById('checkout-form');
            form.hidden = true;
            var el = document.getElementById('checkout-result');
            el.hidden = false;
            var errText = (result && result.error) ? result.error : '';
            var httpText = (result && result.http) ? ('HTTP ' + result.http) : '';
            var detail = errText || httpText;
            // Повторная отправка идёт с тем же client_token — сервер вернёт уже созданный
            // заказ (идемпотентность), поэтому дубль не появится даже после обрыва сети.
            el.innerHTML = '<div class="warn"><div class="big">Ошибка</div>Не удалось отправить заказ. Проверьте соединение и попробуйте ещё раз.' +
                (detail ? '<br><span class="err-detail">' + esc(detail) + '</span>' : '') +
                '</div><button class="btn btn-gold btn-block" type="button" id="retry-order" style="margin-top:14px">Повторить отправку</button>';
            var retry = document.getElementById('retry-order');
            if (retry) retry.addEventListener('click', function () {
                el.hidden = true;
                form.hidden = false;
                state.submitting = false;
                var sb = document.getElementById('submit-order');
                if (sb) { sb.disabled = false; sb.textContent = 'Отправить заказ'; }
            });
        }
    }

    function submitOrder(e) {
        e.preventDefault();
        if (state.submitting) return;         // защита от многократного нажатия
        if (!validate()) return;
        state.submitting = true;
        var sb = document.getElementById('submit-order');
        if (sb) { sb.disabled = true; sb.textContent = 'Отправка…'; }
        var order = buildOrder();
        try { localStorage.setItem(LAST_ORDER_KEY, JSON.stringify(order)); } catch (err) { }
        VANILLA_DELIVERY.submitOrder(order).then(function (res) {
            state.submitting = false;
            if (!res || !res.ok) {
                if (sb) { sb.disabled = false; sb.textContent = 'Отправить заказ'; }
            }
            showResult(res);
        }).catch(function () {
            state.submitting = false;
            if (sb) { sb.disabled = false; sb.textContent = 'Отправить заказ'; }
            showResult({ ok: false });
        });
    }

    /* ---------- Отзывы: данные ---------- */
    function refreshPublicReviews() {
        return VANILLA_DELIVERY.listPublicReviews().then(function (res) {
            if (res && res.ok && Array.isArray(res.reviews)) {
                state.reviews = res.reviews;
                renderHomeReviews();
                if (state.view === 'reviews') renderReviews();
            }
        }).catch(function () { /* офлайн — не трогаем */ });
    }

    function refreshMyReviews() {
        return VANILLA_DELIVERY.getMyReviews().then(function (res) {
            if (!res || !res.ok) return;
            state.myReviews = Array.isArray(res.reviews) ? res.reviews : [];
            state.eligibleOrders = Array.isArray(res.orders) ? res.orders : [];
            renderMyReviews();
            if (state.view === 'order') {
                // обновляем кнопку «Оставить отзыв» на странице заказа
                var info = lastInfo();
                if (info && info.id) renderOrderDetail(orderToInfo(info), null);
            }
        }).catch(function () { /* офлайн — не трогаем */ });
    }

    function starsHtml(rating) {
        var out = '';
        for (var i = 1; i <= 5; i++) {
            out += '<span class="star' + (i <= rating ? ' on' : '') + '">★</span>';
        }
        return out;
    }

    function reviewCardHtml(r) {
        var name = esc(r.customer_name || 'Гость');
        var comment = r.comment ? '<p class="rv-text">' + esc(r.comment) + '</p>' : '';
        var photo = r.photo ? '<img class="rv-photo" src="' + esc(r.photo) + '" alt="" loading="lazy" decoding="async">' : '';
        var reply = r.admin_reply ? '<div class="rv-reply"><b>Ответ Vanilla</b><p>' + esc(r.admin_reply) + '</p></div>' : '';
        return '<article class="review-card">' +
            '<div class="rv-head">' +
                '<span class="rv-avatar">' + esc(name.charAt(0).toUpperCase()) + '</span>' +
                '<span class="rv-name">' + name + '</span>' +
                '<span class="rv-stars">' + starsHtml(r.rating) + '</span>' +
            '</div>' + comment + photo + reply +
        '</article>';
    }

    function renderHomeReviews() {
        var block = document.getElementById('home-reviews-block');
        var el = document.getElementById('home-reviews');
        if (!block || !el) return;
        var list = (state.reviews || []).slice(0, 5);
        if (!list.length) { block.hidden = true; el.innerHTML = ''; return; }
        block.hidden = false;
        el.innerHTML = list.map(reviewCardHtml).join('');
    }

    function computeReviewStats() {
        var list = state.reviews || [];
        var dist = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
        var sum = 0;
        list.forEach(function (r) {
            var v = Number(r.rating) || 5;
            sum += v;
            dist[String(v)] = (dist[String(v)] || 0) + 1;
        });
        return {
            total: list.length,
            avg: list.length ? Math.round((sum / list.length) * 10) / 10 : 0,
            distribution: dist
        };
    }

    function renderReviewsSummary() {
        var el = document.getElementById('reviews-summary');
        if (!el) return;
        var s = computeReviewStats();
        var bars = '';
        for (var i = 5; i >= 1; i--) {
            var cnt = s.distribution[String(i)] || 0;
            var pct = s.total ? Math.round((cnt / s.total) * 100) : 0;
            bars += '<div class="rs-row"><span>' + i + ' ★</span><div class="rs-bar"><i style="width:' + pct + '%"></i></div><span>' + cnt + '</span></div>';
        }
        el.innerHTML = '<div class="rs-top">' +
            '<div class="rs-avg">' + (s.avg || '—') + '</div>' +
            '<div class="rs-meta"><b>' + s.total + ' ' + pluralRu(s.total, 'отзыв', 'отзыва', 'отзывов') + '</b>' +
            '<div class="rs-stars">' + starsHtml(Math.round(s.avg)) + '</div></div>' +
            '</div>' +
            (s.total ? '<div class="rs-bars">' + bars + '</div>' : '');
    }

    function pluralRu(n, one, few, many) {
        var m10 = n % 10, m100 = n % 100;
        if (m10 === 1 && m100 !== 11) return one;
        if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
        return many;
    }

    function renderMyReviews() {
        var el = document.getElementById('reviews-my');
        if (!el) return;
        var html = '';
        if (state.myReviews && state.myReviews.length) {
            html += '<div class="block-head" style="padding:0 0 10px"><h2>Мои отзывы</h2></div>';
            html += state.myReviews.map(function (r) {
                var st = r.status;
                var stLabel = st === 'approved' ? 'Одобрен' : (st === 'hidden' ? 'Скрыт' : 'На проверке');
                return '<div class="my-review">' +
                    '<div class="rv-head"><span class="rv-stars">' + starsHtml(r.rating) + '</span>' +
                    '<span class="status-pill" data-status="' + esc(st) + '">' + stLabel + '</span></div>' +
                    (r.comment ? '<p class="rv-text">' + esc(r.comment) + '</p>' : '') +
                    (r.photo ? '<img class="rv-photo" src="' + esc(r.photo) + '" alt="">' : '') +
                    (r.admin_reply ? '<div class="rv-reply"><b>Ответ Vanilla</b><p>' + esc(r.admin_reply) + '</p></div>' : '') +
                '</div>';
            }).join('');
        }
        el.innerHTML = html;
    }

    function renderReviewsList() {
        var el = document.getElementById('reviews-list');
        if (!el) return;
        var list = state.reviews || [];
        el.innerHTML = list.length
            ? list.map(reviewCardHtml).join('')
            : '<div class="cart-empty">Пока нет одобренных отзывов.<br>Будьте первым — оставьте отзыв о заказе!</div>';
    }

    function renderReviews() {
        renderReviewsSummary();
        renderMyReviews();
        renderReviewsList();
    }

    /* ---------- Отзывы: форма ---------- */
    function eligibleOrders() {
        return (state.eligibleOrders || []).filter(function (o) { return !o.has_review; });
    }

    function renderStarsInput(rating) {
        var box = document.getElementById('review-stars');
        if (!box) return;
        Array.prototype.forEach.call(box.querySelectorAll('.star'), function (b) {
            var v = Number(b.getAttribute('data-star'));
            b.classList.toggle('on', v <= rating);
        });
    }
    function setReviewRating(n) {
        state.review.rating = n;
        renderStarsInput(n);
    }

    function populateReviewOrderSelect(selectedId) {
        var select = document.getElementById('review-order');
        if (!select) return;
        var orders = eligibleOrders();
        select.innerHTML = orders.map(function (o) {
            var label = 'Заказ № ' + String(o.id).slice(0, 8) + ' · ' + formatPrice(orderTotal(o)) + ' · ' + fmtShortDate(o.created_at);
            return '<option value="' + esc(o.id) + '">' + esc(label) + '</option>';
        }).join('') || '<option value="">Нет завершённых заказов без отзыва</option>';

        var has = orders.some(function (o) { return o.id === selectedId; });
        state.review.orderId = has ? selectedId : (orders.length ? orders[0].id : '');
        select.value = state.review.orderId || '';
    }

    function openReviewForm(orderId) {
        state.review = { orderId: '', rating: 0, comment: '', photo: '' };
        var form = document.getElementById('review-form');
        var result = document.getElementById('review-result');
        if (form) form.hidden = false;
        if (result) result.hidden = true;
        var comment = document.getElementById('review-comment');
        if (comment) comment.value = '';
        var file = document.getElementById('review-photo');
        if (file) file.value = '';
        var prev = document.getElementById('review-photo-preview');
        var img = document.getElementById('review-photo-img');
        if (prev) prev.hidden = true;
        if (img) img.removeAttribute('src');
        renderStarsInput(0);

        document.getElementById('review-overlay').hidden = false;
        tgBackButton('show', closeReviewForm);

        // Актуальный список заказов без отзыва + предзаполнение выбранного заказа.
        populateReviewOrderSelect(orderId);
        refreshMyReviews().then(function () { populateReviewOrderSelect(orderId); });
    }

    function closeReviewForm() {
        var ov = document.getElementById('review-overlay');
        tgBackButton('hide');
        if (window.VANILLA_MOTION) window.VANILLA_MOTION.closeSheet(ov);
        else ov.hidden = true;
    }

    function handleReviewPhoto(file) {
        if (!file) return;
        var type = (file.type || '').toLowerCase();
        var name = (file.name || '').toLowerCase();
        var okType = ['image/jpeg', 'image/png', 'image/webp'].indexOf(type) !== -1;
        var okExt = /\.(jpe?g|png|webp)$/.test(name);
        if (!okType && !okExt) {
            alertTg('Поддерживаются только JPG, PNG или WebP.');
            return;
        }
        if (file.size > 2 * 1024 * 1024) {
            alertTg('Фото должно быть не больше 2 МБ.');
            return;
        }
        var reader = new FileReader();
        reader.onload = function () {
            state.review.photo = String(reader.result || '');
            var img = document.getElementById('review-photo-img');
            var prev = document.getElementById('review-photo-preview');
            if (img) img.src = state.review.photo;
            if (prev) prev.hidden = false;
        };
        reader.readAsDataURL(file);
    }

    function clearReviewPhoto() {
        state.review.photo = '';
        var file = document.getElementById('review-photo');
        var prev = document.getElementById('review-photo-preview');
        var img = document.getElementById('review-photo-img');
        if (file) file.value = '';
        if (prev) prev.hidden = true;
        if (img) img.removeAttribute('src');
    }

    function submitReview(e) {
        e.preventDefault();
        if (!state.review.orderId) {
            alertTg('Нет завершённых заказов, на которые можно оставить отзыв.');
            return;
        }
        if (!state.review.rating) {
            alertTg('Поставьте оценку от 1 до 5 звёзд.');
            return;
        }
        var btn = document.getElementById('review-submit');
        if (btn) { btn.disabled = true; btn.textContent = 'Отправка…'; }

        var payload = {
            order_id: state.review.orderId,
            rating: state.review.rating,
            comment: document.getElementById('review-comment').value.trim(),
            photo: state.review.photo || null
        };

        VANILLA_DELIVERY.createReview(payload).then(function (res) {
            if (btn) { btn.disabled = false; btn.textContent = 'Отправить отзыв'; }
            if (res && res.ok) {
                var form = document.getElementById('review-form');
                var result = document.getElementById('review-result');
                if (form) form.hidden = true;
                if (result) {
                    result.hidden = false;
                    result.className = 'result ok';
                    result.innerHTML = '<div class="big">Спасибо за отзыв!</div>' +
                        '<p class="muted">Он появится после проверки администратором.</p>' +
                        '<button class="btn btn-ghost btn-block" type="button" data-close-review style="margin-top:16px">Готово</button>';
                }
                refreshMyReviews();
            } else {
                var msg = (res && res.error) ? res.error : 'Не удалось отправить отзыв';
                if (res && res.code === 'ALREADY_REVIEWED') msg = 'Вы уже оставили отзыв на этот заказ.';
                alertTg(msg);
            }
        }).catch(function () {
            if (btn) { btn.disabled = false; btn.textContent = 'Отправить отзыв'; }
            alertTg('Не удалось отправить отзыв. Проверьте соединение.');
        });
    }

    /* ---------- Навигация по экранам ---------- */
    function showView(id) {
        if (id !== 'cart' && id !== 'order' && id !== 'chat') state.prevView = id;
        state.view = id;
        if (id !== 'order') stopOrderPolling();
        Array.prototype.forEach.call(document.querySelectorAll('.view'), function (v) {
            v.classList.toggle('active', v.id === 'view-' + id);
        });
        Array.prototype.forEach.call(document.querySelectorAll('.nav-item'), function (b) {
            b.classList.toggle('active', b.getAttribute('data-view') === id);
        });
        window.scrollTo(0, 0);
        refreshCartbar();
        if (id === 'menu') { renderMenu(); updateMenuBack(); }
        if (id === 'cart') renderCartPage();
        if (id === 'favorites') renderFavorites();
        if (id === 'profile') renderProfile();
        if (id === 'reviews') renderReviews();
    }

    /* ---------- Обработчики ---------- */
    function bindUI() {
        // Глобальная делегация кликов
        document.addEventListener('click', function (e) {
            // Переход по экранам (корзину открываем через openCart, чтобы запомнить, откуда пришли)
            var nav = e.target.closest('[data-view]');
            if (nav) {
                var target = nav.getAttribute('data-view');
                if (target === 'cart') openCart(); else showView(target);
                return;
            }

            // Баннеры: ручное переключение (точки, стрелки) и действие кнопки
            var bd = e.target.closest('[data-banner-nav]');
            if (bd) {
                stopBannerAutoplay();
                setBannerSlide(Number(bd.getAttribute('data-banner-nav')));
                startBannerAutoplay();
                return;
            }
            var bp = e.target.closest('[data-banner-prev]');
            if (bp) {
                stopBannerAutoplay();
                setBannerSlide(state.bannerIndex - 1);
                startBannerAutoplay();
                return;
            }
            var bn = e.target.closest('[data-banner-next]');
            if (bn) {
                stopBannerAutoplay();
                setBannerSlide(state.bannerIndex + 1);
                startBannerAutoplay();
                return;
            }
            var bb = e.target.closest('[data-banner-btn]');
            if (bb) { handleBannerClick(Number(bb.getAttribute('data-banner-btn'))); return; }

            // Витрина десертов: посмотреть фото / уточнить наличие
            var dv = e.target.closest('[data-dessert-view]');
            if (dv) { viewDessertShowcase(dv.getAttribute('data-dessert-view')); return; }
            var da = e.target.closest('[data-dessert-ask]');
            if (da) { askDessertAvailability(); return; }

            // Закрытие 3D-лайтбокса витрины (по фону или крестику).
            var dc = e.target.closest('[data-dss-close]');
            if (dc) { closeDessertShowcase(); return; }

            // Категория (плитка на главной)
            var ct = e.target.closest('[data-cat]');
            if (ct) {
                var cid = ct.getAttribute('data-cat');
                selectCategory(cid === 'all' ? null : cid);
                return;
            }

            // Аккордеон: раскрыть / свернуть раздел «Кухня» / «Бар»
            var acc = e.target.closest('[data-accordion]');
            if (acc) {
                var cid = acc.getAttribute('data-accordion');
                state.accordionOpen[cid] = !state.accordionOpen[cid];
                state.menuCategory = null;
                renderMenu();
                return;
            }

            // Открыть заказ (карточка на главной)
            var od = e.target.closest('[data-order]');
            if (od) { openOrder(od.getAttribute('data-order')); return; }

            // Открыть чат с администратором
            var ch = e.target.closest('[data-chat]');
            if (ch) { openChat(ch.getAttribute('data-chat')); return; }

            // Изменить заказ (клиент, только пока статус 'new')
            var eo = e.target.closest('[data-edit-order]');
            if (eo) { openEditOrder(eo.getAttribute('data-edit-order')); return; }

            // Отменить заказ (клиент, только пока статус 'new')
            var co = e.target.closest('[data-cancel-order]');
            if (co) { confirmCancelOrder(co.getAttribute('data-cancel-order')); return; }

            // Модалка «Изменить заказ»: изменить количество / удалить позицию / сохранить комментарий / закрыть
            var oep = e.target.closest('[data-oe-plus]');
            if (oep) { clientEditQty(oep.getAttribute('data-oe-plus'), 1); return; }
            var oem = e.target.closest('[data-oe-minus]');
            if (oem) { clientEditQty(oem.getAttribute('data-oe-minus'), -1); return; }
            var oer = e.target.closest('[data-oe-remove]');
            if (oer) { clientEditRemove(oer.getAttribute('data-oe-remove')); return; }
            var oesc = e.target.closest('[data-oe-save-comment]');
            if (oesc) { clientEditSaveComment(); return; }
            var oec = e.target.closest('[data-close-order-edit]');
            if (oec) { closeEditOrder(); return; }

            // Повторить заказ (из профиля или со страницы заказа)
            var re = e.target.closest('[data-reorder]');
            if (re) { reorderOrder(re.getAttribute('data-reorder')); return; }

            // Обновить статус заказа (профиль или страница заказа)
            var sr = e.target.closest('[data-status-refresh]');
            if (sr) {
                var oid = sr.getAttribute('data-status-refresh');
                if (oid) refreshOrderStatus(oid); else refreshStatus();
                return;
            }

            // Отзыв: открыть форму / закрыть
            var ro = e.target.closest('[data-review-order]');
            if (ro) { openReviewForm(ro.getAttribute('data-review-order')); return; }
            var cr = e.target.closest('[data-close-review]');
            if (cr) { closeReviewForm(); return; }

            // Избранное
            var cd = e.target.closest('[data-close-dish]');
            if (cd) { closeDish(); return; }

            var fav = e.target.closest('[data-fav]');
            if (fav) { toggleFavorite(fav.getAttribute('data-fav')); return; }

            // Действия количества (+/-/удалить)
            var act = e.target.closest('[data-act]');
            if (act) {
                var id = act.getAttribute('data-id');
                var a = act.getAttribute('data-act');
                if (a === 'plus') addDish(id);
                else if (a === 'minus') decDish(id);
                else if (a === 'remove') {
                    var row = act.closest('.cart-item');
                    if (window.VANILLA_MOTION && row) {
                        window.VANILLA_MOTION.animateRemove(row, function () { removeDish(id); });
                    } else {
                        removeDish(id);
                    }
                }
                return;
            }

            // Открытие блюда
            var card = e.target.closest('[data-dish]');
            if (card && !e.target.closest('button')) {
                openDish(card.getAttribute('data-dish'));
                return;
            }
        });

        // Шапка и плавающая панель: корзина
        document.getElementById('tb-cart').addEventListener('click', openCart);
        document.getElementById('cartbar-btn').addEventListener('click', openCart);
        document.getElementById('cart-back').addEventListener('click', closeCart);
        document.getElementById('order-back').addEventListener('click', function () { var back = state.prevView || 'home'; showView(back); if (back === 'home') renderHomeOrder(); });
        document.getElementById('chat-back').addEventListener('click', closeChat);
        document.getElementById('checkout-btn').addEventListener('click', openCheckout);
        document.getElementById('checkout-close').addEventListener('click', closeCheckout);
        document.getElementById('success-close').addEventListener('click', function () {
            var ov = document.getElementById('success-overlay');
            if (window.VANILLA_MOTION) window.VANILLA_MOTION.closeSheet(ov, function () { showView('menu'); });
            else { ov.hidden = true; showView('menu'); }
        });
        document.getElementById('success-back').addEventListener('click', function () {
            var ov = document.getElementById('success-overlay');
            if (window.VANILLA_MOTION) window.VANILLA_MOTION.closeSheet(ov, function () { showView('menu'); });
            else { ov.hidden = true; showView('menu'); }
        });
        document.getElementById('success-status').addEventListener('click', function () {
            var ov = document.getElementById('success-overlay');
            var info = lastInfo();
            var cb = function () {
                if (info && info.id) openOrder(info.id);
                else { showView('profile'); renderProfile(); }
            };
            if (window.VANILLA_MOTION) window.VANILLA_MOTION.closeSheet(ov, cb);
            else { ov.hidden = true; cb(); }
        });

        // Закрытие шторок по фону
        Array.prototype.forEach.call(document.querySelectorAll('.sheet-overlay'), function (ov) {
            ov.addEventListener('click', function (e) {
                if (e.target === ov) {
                    if (ov.id === 'dish-overlay') closeDish();
                    else if (ov.id === 'checkout-overlay') closeCheckout();
                    else if (ov.id === 'review-overlay') closeReviewForm();
                    else if (ov.id === 'client-edit-overlay') closeEditOrder();
                    else if (window.VANILLA_MOTION) window.VANILLA_MOTION.closeSheet(ov);
                    else ov.hidden = true;
                }
            });
        });

        // Меню: поиск и сортировка
        document.getElementById('menu-search').addEventListener('input', debounce(function () {
            state.menuQuery = this.value.trim();
            renderMenu();
        }, 150));
        document.getElementById('menu-sort').addEventListener('click', function () {
            state.menuSort = (state.menuSort === 'asc') ? 'desc' : 'asc';
            this.textContent = (state.menuSort === 'asc') ? 'Цена ↑' : 'Цена ↓';
            renderMenu();
        });
        document.getElementById('menu-back').addEventListener('click', function () {
            // Возврат на предыдущий уровень меню: сначала сбрасываем поиск, затем категорию.
            if (state.menuQuery) {
                state.menuQuery = '';
                var si = document.getElementById('menu-search');
                if (si) si.value = '';
            } else {
                state.menuCategory = null;
            }
            renderColumnTabs();
            renderMenu();
        });

        // Поиск (экран): открываем с сохранением точки возврата, чтобы кнопка «Назад»
        // возвращала туда, откуда клиент пришёл, а не зацикливалась на поиске.
        document.getElementById('tb-search').addEventListener('click', function () {
            if (state.view !== 'search') state.searchReturnView = state.view;
            showView('search');
        });
        document.getElementById('search-back').addEventListener('click', function () {
            showView(state.searchReturnView || 'home');
        });
        document.getElementById('search-input').addEventListener('input', debounce(renderSearch, 150));

        // Оформление: тип и оплата
        document.getElementById('seg-type').addEventListener('click', function (e) {
            var b = e.target.closest('.seg-btn'); if (!b) return;
            state.deliveryType = b.getAttribute('data-val');
            setSeg('seg-type', state.deliveryType);
            applyTypeUI();
        });
        document.getElementById('seg-pay').addEventListener('click', function (e) {
            var b = e.target.closest('.seg-btn'); if (!b) return;
            state.paymentMethod = b.getAttribute('data-val');
            setSeg('seg-pay', state.paymentMethod);
            applyBankUI();
        });
        document.getElementById('bank-list').addEventListener('click', function (e) {
            var b = e.target.closest('[data-bank-id]'); if (!b) return;
            selectBank(b.getAttribute('data-bank-id'));
        });

        document.getElementById('checkout-form').addEventListener('submit', submitOrder);

        // Профиль: поделиться контактом и согласие на рассылку.
        document.getElementById('share-contact').addEventListener('click', shareContact);
        document.getElementById('profile-consent').addEventListener('change', function () {
            setConsent(this.checked);
        });

        // Отзывы: экран и форма
        document.getElementById('reviews-back').addEventListener('click', function () { showView('home'); });
        document.getElementById('reviews-write-btn').addEventListener('click', function () { openReviewForm(null); });
        document.getElementById('review-close').addEventListener('click', closeReviewForm);
        document.getElementById('review-stars').addEventListener('click', function (e) {
            var b = e.target.closest('.star'); if (!b) return;
            setReviewRating(Number(b.getAttribute('data-star')));
        });
        document.getElementById('review-photo').addEventListener('change', function () {
            handleReviewPhoto(this.files && this.files[0]);
        });
        document.getElementById('review-photo-remove').addEventListener('click', clearReviewPhoto);
        document.getElementById('review-order').addEventListener('change', function () {
            state.review.orderId = this.value;
        });
        document.getElementById('review-form').addEventListener('submit', submitReview);

        // Баннеры: свайп влево/вправо для ручного переключения (iPhone).
        var bannerEl = document.getElementById('home-banners');
        var touchStartX = null;
        bannerEl.addEventListener('touchstart', function (e) {
            if (e.touches && e.touches.length === 1) touchStartX = e.touches[0].clientX;
        }, { passive: true });
        bannerEl.addEventListener('touchend', function (e) {
            if (touchStartX === null) return;
            var x = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0].clientX : touchStartX;
            var dx = x - touchStartX;
            touchStartX = null;
            if (Math.abs(dx) < 40) return;
            stopBannerAutoplay();
            setBannerSlide(state.bannerIndex + (dx < 0 ? 1 : -1));
            startBannerAutoplay();
        }, { passive: true });
    }

    /* Применяем данные меню: сохраняем в state, строим индексы и перерисовываем экраны */
    var lastDataSignature = '';
    function applyData(data) {
        if (!data || !data.categories) return;
        var sig = '';
        try { sig = JSON.stringify(data); } catch (e) { sig = ''; }
        if (sig && sig === lastDataSignature) return; // данные не изменились — не перерисовываем
        lastDataSignature = sig;
        state.data = data;
        state.dishIndex = {};
        state.catIndex = {};
        (data.categories || []).forEach(function (c) {
            state.catIndex[c.id] = c;
            (c.dishes || []).forEach(function (d) { state.dishIndex[d.id] = d; });
        });
        renderHome();
        renderColumnTabs();
        // Рендерим только текущий экран — остальные строятся лениво при переходе.
        if (state.view === 'menu') renderMenu();
        else if (state.view === 'favorites') renderFavorites();
        else if (state.view === 'search') renderSearch();
        else if (state.view === 'profile') renderProfile();
        refreshCartbar();
    }

    /* Лёгкий декоративный снегопад (только гостевая витрина, без кликов) */
    function spawnSnow() {
        var container = document.getElementById('snowfall');
        if (!container) return;
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        var small = window.innerWidth < 520;
        var layers = [
            { cls: 'sf-back',  count: small ? 22 : 34, size: [2, 4],  dur: [24, 40], op: [.10, .20], blur: [.8, 1.6] },
            { cls: 'sf-mid',   count: small ? 14 : 20, size: [4, 7],  dur: [17, 28], op: [.16, .30], blur: [.2, .6] },
            { cls: 'sf-front', count: small ? 8  : 12, size: [7, 11], dur: [12, 20], op: [.24, .40], blur: [1.4, 2.4] }
        ];
        layers.forEach(function (l) {
            for (var i = 0; i < l.count; i++) {
                var s = document.createElement('span');
                s.className = 'snowflake ' + l.cls;
                var d = (l.size[0] + Math.random() * (l.size[1] - l.size[0])).toFixed(1);
                s.style.width = d + 'px';
                s.style.height = d + 'px';
                s.style.left = (Math.random() * 100).toFixed(2) + '%';
                s.style.opacity = (l.op[0] + Math.random() * (l.op[1] - l.op[0])).toFixed(2);
                s.style.animationDuration = (l.dur[0] + Math.random() * (l.dur[1] - l.dur[0])).toFixed(2) + 's';
                s.style.animationDelay = (-Math.random() * 40).toFixed(2) + 's';
                s.style.setProperty('--sway', (Math.random() * 30 + 6).toFixed(0) + 'px');
                s.style.setProperty('--rot', (Math.random() * 40 - 20).toFixed(0) + 'deg');
                if (Math.random() < 0.5) {
                    s.style.borderRadius = '50%';
                } else {
                    s.style.borderRadius = (44 + Math.random() * 10).toFixed(0) + '% ' + (44 + Math.random() * 10).toFixed(0) + '%';
                }
                s.style.filter = 'blur(' + (l.blur[0] + Math.random() * (l.blur[1] - l.blur[0])).toFixed(1) + 'px)';
                container.appendChild(s);
            }
        });
    }

function spawnGarland() {
        var container = document.getElementById('garland');
        if (!container) return;
        var wire = document.createElement('span');
        wire.className = 'garland-wire';
        container.appendChild(wire);

        var pineSvg = '<svg viewBox="0 0 80 60" fill="none" aria-hidden="true"><path d="M8 44 C 30 28, 56 26, 74 32" stroke="#174B38" stroke-width="2" stroke-linecap="round"/><g stroke="#174B38" stroke-width="1.6" stroke-linecap="round"><path d="M16 40 L 23 28"/><path d="M20 38 L 13 26"/><path d="M28 34 L 36 22"/><path d="M32 33 L 24 21"/><path d="M42 31 L 51 19"/><path d="M46 30 L 37 18"/><path d="M57 29 L 66 19"/><path d="M61 29 L 53 18"/><path d="M70 30 L 78 24"/><path d="M72 31 L 66 22"/></g></svg>';
        var pl = document.createElement('span');
        pl.className = 'pine-sprig pine-l';
        pl.innerHTML = pineSvg;
        container.appendChild(pl);
        var pr = document.createElement('span');
        pr.className = 'pine-sprig pine-r';
        pr.innerHTML = pineSvg;
        container.appendChild(pr);

        var colors = [
            { bg: '#F4D58A', glow: 'rgba(244,213,138,.8)' },
            { bg: '#FFE9B8', glow: 'rgba(255,233,184,.8)' },
            { bg: '#D8BD83', glow: 'rgba(216,189,131,.75)' }
        ];
        var n = 15;
        for (var i = 0; i < n; i++) {
            var b = document.createElement('span');
            b.className = 'g-bulb';
            var c = colors[i % colors.length];
            var t = n === 1 ? 0 : i / (n - 1);
            b.style.background = c.bg;
            b.style.color = c.bg;
            b.style.boxShadow = '0 0 6px ' + c.glow + ',0 0 14px ' + c.glow;
            b.style.left = (6 + (88 * t)).toFixed(2) + '%';
            b.style.top = (12 + Math.sin(Math.PI * t) * 9).toFixed(1) + 'px';
            b.style.setProperty('--dur', (3.4 + Math.random() * 2.2).toFixed(2) + 's');
            b.style.setProperty('--delay', (-Math.random() * 5).toFixed(2) + 's');
            container.appendChild(b);
        }
    }

    /* ---------- Инициализация ---------- */
    function init() {
        loadCart();
        loadFavorites();
        bindUI();
        spawnSnow();
        spawnGarland();
        // Скелетоны до появления меню (кэш приходит мгновенно, но на слабой сети видно).
        var menuEl = document.getElementById('menu');
        if (menuEl && !menuEl.children.length) menuEl.innerHTML = skeletonMenuHtml(4);
        // Банки для оплаты переводом (фоном)
        VANILLA_DELIVERY.getBanks().then(function (res) {
            if (res && res.ok && Array.isArray(res.banks)) state.banks = res.banks;
        }).catch(function () { });

        // iPhone: при открытии клавиатуры держим активное поле в зоне видимости.
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', function () {
                var active = document.activeElement;
                if (active && active.tagName === 'INPUT' && active.closest && active.closest('.sheet')) {
                    try { active.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
                    catch (e) { active.scrollIntoView(); }
                }
            });
        }

        // Глубокая ссылка из Telegram: ?order=<uuid> открывает конкретный заказ
        try {
            var m = /[?&]order=([^&]+)/.exec(window.location.search);
            if (m && m[1]) openOrder(decodeURIComponent(m[1]));
        } catch (e) { }

        // Глубокая ссылка из Telegram: ?review=<uuid> сразу открывает форму отзыва.
        try {
            var rm = /[?&]review=([^&]+)/.exec(window.location.search);
            if (rm && rm[1]) {
                var rid = decodeURIComponent(rm[1]);
                refreshMyReviews().then(function () { openReviewForm(rid); });
            }
        } catch (e) { }

        // Telegram: имя для профиля и формы
        try {
            var tg = (window.Telegram && window.Telegram.WebApp) ? window.Telegram.WebApp : null;
            if (tg) {
                tg.ready();
                tg.expand();
                // Не даём Telegram-жесту «свайп вниз» закрывать приложение при прокрутке вверх
                if (typeof tg.disableVerticalSwipes === 'function') { tg.disableVerticalSwipes(); }
                // Подгоняем нативные цвета Telegram под фирменный стиль
                if (typeof tg.setHeaderColor === 'function') { try { tg.setHeaderColor('#F8F5ED'); } catch (e) {} }
                if (typeof tg.setBackgroundColor === 'function') { try { tg.setBackgroundColor('#F8F5ED'); } catch (e) {} }
                var u = tg.initDataUnsafe && tg.initDataUnsafe.user;
                if (u && u.first_name) {
                    var nm = document.getElementById('co-name');
                    if (nm && !nm.value) nm.value = u.first_name;
                }
            }
        } catch (e) { }

        var loading = document.getElementById('loading');
        if (!loading) { /* статической заглушки нет — создаём временно */ }

        // 1) Мгновенно показываем меню из кэша/seed (быстрый старт)
        try {
            applyData(VANILLA_DELIVERY.loadCachedData());
        } catch (e) { }

        // 2) Фоном подтягиваем свежее меню из Supabase и обновляем, если оно изменилось
        VANILLA_DELIVERY.loadDataAsync().then(function (data) {
            applyData(data);
        }).catch(function () {
            var el = document.getElementById('menu');
            if (el && !el.querySelector('.menu-card')) {
                el.innerHTML = '<div class="cart-empty">Не удалось загрузить меню. Проверьте соединение.</div>';
            }
        });

        // 3) Синхронизируем список заказов пользователя с сервером (только его заказы).
        refreshMyOrders();

        // 3b) Подтягиваем свой профиль (сохранённый телефон, согласие на рассылку).
        refreshMe();

        // 3b2) Подтягиваем глобальную скидку (переключатель в админке).
        refreshGlobalDiscount();

        // 3c) Отзывы: одобренные (для главной и раздела) и мои (для формы и страницы заказа).
        refreshPublicReviews();
        refreshMyReviews();

        // 3d) Баннеры и акции: активные и в окне показа (из Supabase).
        loadBanners();

        // 3e) Витрина десертов «Десерты сегодня» (фото дня из Supabase).
        loadDessertShowcase();

        // 4) Фоновое обновление статуса своих заказов, пока открыт главный экран/профиль.
        setInterval(function () {
            if (document.hidden) return;
            if (state.view === 'home' || state.view === 'profile') { refreshMyOrders(); refreshMe(); }
            refreshGlobalDiscount();
            loadDessertShowcase();
        }, 30000);

        // 5) Стоп-лист в реальном времени: раз в минуту подтягиваем меню
        //    (админ может скрыть/вернуть блюдо — гость увидит без перезахода).
        setInterval(function () {
            if (document.hidden) return;
            VANILLA_DELIVERY.loadDataAsync().then(function (data) {
                if (data) applyData(data);
            }).catch(function () { });
        }, 60000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
