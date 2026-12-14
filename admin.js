/* =========================================================================
   VANILLA ADMIN — панель управления
   Авторизация: Telegram WebApp initData (проверка подписи на сервере) +
   белый список ADMIN_TELEGRAM_IDS. Никакие секреты не хранятся на клиенте.
   ========================================================================= */
(function () {
  'use strict';

  var SUPABASE_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co';
  var ANON_KEY = 'sb_publishable_lGqRMli0RM9L5kKJe7PmZw_5YxTEjz0';
  var API = {
    listOrders: SUPABASE_URL + '/functions/v1/list-orders',
    updateOrder: SUPABASE_URL + '/functions/v1/update-order',
    editOrder: SUPABASE_URL + '/functions/v1/edit-order',
    getBanks: SUPABASE_URL + '/functions/v1/get-banks',
    saveBanks: SUPABASE_URL + '/functions/v1/save-banks',
    listCustomers: SUPABASE_URL + '/functions/v1/list-customers',
    getCustomer: SUPABASE_URL + '/functions/v1/get-customer',
    updateCustomer: SUPABASE_URL + '/functions/v1/update-customer',
    listReviews: SUPABASE_URL + '/functions/v1/list-reviews',
    updateReview: SUPABASE_URL + '/functions/v1/update-review',
    updateDishNew: SUPABASE_URL + '/functions/v1/update-dish-new',
    manageMenu: SUPABASE_URL + '/functions/v1/manage-menu',
    listBannersAdmin: SUPABASE_URL + '/functions/v1/list-banners-admin',
    saveBanner: SUPABASE_URL + '/functions/v1/save-banner',
    deleteBanner: SUPABASE_URL + '/functions/v1/delete-banner',
    listCampaigns: SUPABASE_URL + '/functions/v1/list-campaigns',
    saveCampaign: SUPABASE_URL + '/functions/v1/save-campaign',
    deleteCampaign: SUPABASE_URL + '/functions/v1/delete-campaign',
    runCampaigns: SUPABASE_URL + '/functions/v1/run-campaigns',
    campaignTest: SUPABASE_URL + '/functions/v1/campaign-test',
    getAnalytics: SUPABASE_URL + '/functions/v1/get-analytics',
    getDiscount: SUPABASE_URL + '/functions/v1/get-discount',
    saveDiscount: SUPABASE_URL + '/functions/v1/save-discount',
    getDessertShowcase: SUPABASE_URL + '/functions/v1/get-dessert-showcase',
    saveDessertShowcase: SUPABASE_URL + '/functions/v1/save-dessert-showcase',
    getOrderMessages: SUPABASE_URL + '/functions/v1/get-order-messages',
    sendMessage: SUPABASE_URL + '/functions/v1/send-message',
    markMessagesRead: SUPABASE_URL + '/functions/v1/mark-messages-read',
    chatToken: SUPABASE_URL + '/functions/v1/chat-token',
  };

  var STATUS = {
    new: { label: 'Новый', cls: 'new' },
    accepted: { label: 'Принят в работу', cls: 'accepted' },
    cooking: { label: 'Готовится', cls: 'cooking' },
    ready: { label: 'Готов к выдаче', cls: 'ready' },
    delivering: { label: 'Доставляется', cls: 'delivering' },
    done: { label: 'Завершён', cls: 'done' },
    canceled: { label: 'Отменён', cls: 'canceled' },
  };

  // Логичный следующий шаг в зависимости от текущего статуса.
  var NEXT = {
    new: ['accepted'],
    accepted: ['cooking'],
    cooking: ['ready', 'delivering'],
    ready: ['done'],
    delivering: ['done'],
  };

  var state = {
    orders: [],
    banks: [],
    customers: [],
    reviews: [],
    reviewStats: { total: 0, avg: 0, distribution: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 } },
    reviewFilter: 'all',
    review: null,       // открытая карточка отзыва
    filter: 'all',
    editingBankId: null,
    authorized: false,
    loading: false,
    seenIds: {},        // id заказов, уже показанных (для подсветки новых)
    firstLoad: true,
    newIds: {},         // id новых заказов (подсветка)
    pendingStatus: {},  // защита от повторных кликов по статусу
    pendingFee: {},     // защита от повторных кликов по стоимости доставки
    cust: {             // фильтры и сортировка клиентов
      search: '',
      segment: 'all',   // all | new | regular | inactive
      reg: 'any',       // период регистрации
      last: 'any',      // период последнего заказа
      sort: 'registered_desc',
    },
    customer: null,     // открытая карточка клиента
    menu: null,         // payload меню (menu_data)
    menuFilter: 'all',  // all | new
    menuSearch: '',     // поиск по блюдам
    editingDishId: null, // id блюда в модалке редактирования (null = создание)
    editingDishNew: null, // исходные настройки NEW при открытии модалки (для определения изменений)
    dishPhotoData: '',  // data URL нового фото или существующий http(s) URL
    dishOriginalPhoto: '', // фото до открытия модалки (для определения, менялось ли оно)
    banners: [],        // баннеры (из list-banners-admin)
    bannerStats: { total: 0, active: 0, impressions: 0, clicks: 0, ctr: 0 },
    editingBannerId: null, // uuid баннера в открытой модалке (null = создание)
    bannerPhoto: '',    // data URL нового фото или существующий http(s) URL
    campaigns: [],      // кампании рассылок (из list-campaigns)
    campaignStats: { total: 0, active: 0, sent: 0, failed: 0, returned: 0 },
    campaignHistory: [],// история отправок (последние 100)
    editingCampaignId: null, // uuid кампании в модалке (null = создание)
    campaignRunBusy: false,  // защита от повторного клика по «Запустить»
    analytics: null,         // payload аналитики (get-analytics)
    anaFrom: '',             // фильтр «с даты» (YYYY-MM-DD)
    anaTo: '',               // фильтр «по дату» (YYYY-MM-DD)
    discount: null,          // глобальная скидка (get-discount: {enabled, percent})
    dessertShowcase: null,   // витрина десертов (get-dessert-showcase: {photo_url, updated_at})
    dscPhotos: [],           // data URL выбранных новых фото витрины (до 4)
    section: 'orders',       // текущий раздел админки
    sectionHistory: [],      // история разделов для кнопки «Назад»
    // Vanilla Chat
    chatThreads: [],         // список диалогов (get-order-messages без order_id)
    chatFilter: 'all',       // all | unread | active
    chatSearch: '',
    chatOrderId: null,       // открытый диалог (uuid заказа)
    chatOrder: null,         // инфо заказа открытого диалога
    chatMessages: [],        // сообщения открытого диалога (от старых к новым)
    chatHasMore: false,
    chatLoadingOlder: false,
    chatSending: false,
    mediaRecorder: null,
    recChunks: [],
    recStart: 0,
    recTimer: null,
    recMime: '',
    // Редактирование состава заказа
    editOrderId: null,
    oeSearch: '',
    oeBusy: false,
  };

  // Локальный превью-режим (только для предпросмотра вне Telegram).
  // В production недоступен: admin.html этот флаг не устанавливает.
  var MOCK = window.VANILLA_ADMIN_MOCK || null;

  // Максимальное время ожидания сетевого запроса (мс).
  var REQUEST_TIMEOUT_MS = 10000;

  /* ---------- utils ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function fmtPrice(n) {
    n = Number(n) || 0;
    return (Math.round(n * 100) / 100) + ' смн';
  }
  function fmtTime(iso) {
    if (!iso) return '—';
    try {
      var d = new Date(iso);
      var hh = String(d.getHours()).padStart(2, '0');
      var mm = String(d.getMinutes()).padStart(2, '0');
      var dd = String(d.getDate()).padStart(2, '0');
      var mo = String(d.getMonth() + 1).padStart(2, '0');
      return hh + ':' + mm + ' · ' + dd + '.' + mo;
    } catch (e) { return '—'; }
  }
  function fmtClock(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return m + ':' + String(s).padStart(2, '0');
  }
  // Локальная дата заказа (YYYY-MM-DD) для сравнения с «сегодня».
  function localDay(iso) {
    if (!iso) return '';
    try {
      var d = new Date(iso);
      return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    } catch (e) { return ''; }
  }
  function genToken() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    } catch (e) { /* ignore */ }
    return 'ct_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
  }
  function initData() {
    if (MOCK) return 'mock-init-data';
    try {
      if (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData) {
        return window.Telegram.WebApp.initData;
      }
    } catch (e) { /* ignore */ }
    return '';
  }
  function statusInfo(s) { return STATUS[s] || { label: s || '—', cls: 'new' }; }
  // Нативный Telegram BackButton: показываем/скрываем и задаём действие.
  // Используется, чтобы аппаратный «назад»/стрелка Telegram закрывали модалку,
  // а не выходили из мини-приложения в меню бота/магазин.
  function tgBackButton(action, handler) {
    try {
      var btn = (window.Telegram && window.Telegram.WebApp) ? window.Telegram.WebApp.BackButton : null;
      if (!btn) return;
      if (action === 'show') { btn.show(); if (handler) btn.onClick(handler); }
      else if (action === 'hide') { btn.hide(); }
    } catch (e) { /* ignore */ }
  }
  // Закрывает открытую модалку (для кнопки «Назад» в шапке). Возвращает true, если закрыл.
  function closeOpenModal() {
    var photo = document.getElementById('chat-photo-overlay');
    if (photo && !photo.hidden) { closeChatPhoto(); return true; }
    if (!document.getElementById('customer-modal').hidden) { closeCustomerModal(); return true; }
    if (!document.getElementById('dish-edit-modal').hidden) { closeDishEditModal(); return true; }
    if (!document.getElementById('bank-modal').hidden) { closeBankModal(); return true; }
    if (!document.getElementById('review-modal').hidden) { closeReviewModal(); return true; }
    if (!document.getElementById('category-modal').hidden) { closeCategoryModal(); return true; }
    if (!document.getElementById('banner-modal').hidden) { closeBannerModal(); return true; }
    if (!document.getElementById('campaign-modal').hidden) { closeCampaignModal(); return true; }
    if (!document.getElementById('campaign-run-modal').hidden) { closeCampaignRunModal(); return true; }
    return false;
  }
  // Открыта ли хоть одна модалка (включая полноэкранный просмотр фото чата).
  function isAnyModalOpen() {
    var photo = document.getElementById('chat-photo-overlay');
    if (photo && !photo.hidden) return true;
    return ['customer-modal', 'dish-edit-modal', 'bank-modal', 'review-modal',
      'category-modal', 'banner-modal', 'campaign-modal', 'campaign-run-modal']
      .some(function (id) { var el = document.getElementById(id); return el && !el.hidden; });
  }
  // Показывает/скрывает верхнюю кнопку «Назад» в шапке.
  function showBackButton(show) {
    var b = document.getElementById('btn-back');
    if (b) b.hidden = !show;
  }
  // Синхронизирует обе кнопки «Назад» (верхнюю и Telegram) с текущим состоянием.
  function syncBackButton() {
    if (isAnyModalOpen() || state.sectionHistory.length) {
      tgBackButton('show', goBack);
    } else {
      tgBackButton('hide');
    }
    showBackButton(state.sectionHistory.length > 0);
  }
  // Возврат назад: сначала закрываем модалку, затем идём по истории разделов.
  // Внутренний «Назад» НЕ вызывает history.back(): используем in-memory историю
  // и replaceState, чтобы случайно не уйти из админки в клиентское меню.
  function goBack() {
    if (closeOpenModal()) { syncBackButton(); return; }
    // В разделе «Сообщения» сначала закрываем открытый диалог, затем — раздел.
    if (state.section === 'messages' && state.chatOrderId) {
      closeChatThread();
      syncBackButton();
      return;
    }
    var prev = state.sectionHistory.pop();
    if (prev) {
      applySection(prev, false);
      writeHash(prev, true);
    } else {
      syncBackButton();
    }
  }

  // Отдельный выход из админки: закрывает Telegram Mini App.
  // Вне Telegram WebApp.close недоступен — просто остаёмся на месте.
  function exitAdmin() {
    try {
      if (window.Telegram && window.Telegram.WebApp && typeof window.Telegram.WebApp.close === 'function') {
        window.Telegram.WebApp.close();
      }
    } catch (e) { /* ignore */ }
  }

  /* ---------- api ---------- */
  function apiCall(url, body) {
    if (MOCK) return MOCK(url, body || {});
    return new Promise(function (resolve) {
      var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      var settled = false;
      var timer = null;
      function done(res) {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(res);
      }

      // Ограничение ожидания: если сервер не ответил за 10 секунд — не висим вечно.
      timer = setTimeout(function () {
        done({ ok: false, data: { error: 'timeout' }, http: 0, timedOut: true });
        if (ctrl) { try { ctrl.abort(); } catch (e) { /* ignore */ } }
      }, REQUEST_TIMEOUT_MS);

      fetch(url, {
        method: 'POST',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          apikey: ANON_KEY,
          Authorization: 'Bearer ' + ANON_KEY,
        },
        body: JSON.stringify(body || {}),
        signal: ctrl ? ctrl.signal : undefined,
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          done({ ok: r.ok && d.ok === true, data: d, http: r.status });
        });
      }).catch(function (e) {
        var timedOut = !!(e && e.name === 'AbortError');
        done({ ok: false, data: { error: timedOut ? 'timeout' : (e && e.message ? e.message : 'network error') }, http: 0, timedOut: timedOut });
      });
    });
  }
  function loadOrders() { return apiCall(API.listOrders, { initData: initData() }); }
  function loadBanks() { return apiCall(API.getBanks, { initData: initData() }); }
  function setStatus(orderId, status) {
    return apiCall(API.updateOrder, { initData: initData(), order_id: orderId, status: status });
  }
  function setDeliveryFee(orderId, fee) {
    return apiCall(API.updateOrder, { initData: initData(), order_id: orderId, delivery_fee: fee });
  }
  function editOrder(orderId, payload) {
    var body = { initData: initData(), order_id: orderId };
    Object.keys(payload || {}).forEach(function (k) { body[k] = payload[k]; });
    return apiCall(API.editOrder, body);
  }
  function findFeeInput(orderId) {
    var all = document.querySelectorAll('.fee-input');
    for (var i = 0; i < all.length; i++) {
      if (all[i].getAttribute('data-fee-order-id') === orderId) return all[i];
    }
    return null;
  }
  function handleFeeSave(orderId) {
    if (!orderId) return;
    var input = findFeeInput(orderId);
    var raw = input ? input.value.trim() : '';
    var fee = raw === '' ? 0 : Number(raw);
    if (!isFinite(fee) || fee < 0) {
      toast('Введите корректную стоимость доставки', 'error');
      return;
    }
    if (state.pendingFee[orderId]) return;
    state.pendingFee[orderId] = true;
    setDeliveryFee(orderId, fee).then(function (res) {
      state.pendingFee[orderId] = false;
      if (res.ok) {
        var o = state.orders.filter(function (x) { return x.id === orderId; })[0];
        if (o) o.delivery_fee = fee;
        renderOrders();
        toast('Стоимость доставки сохранена', 'ok');
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось сохранить: ' + err, 'error');
      }
    });
  }
  function saveBanks(banks) {
    return apiCall(API.saveBanks, { initData: initData(), banks: banks });
  }
  function loadCustomers() { return apiCall(API.listCustomers, { initData: initData() }); }
  function getCustomer(id) { return apiCall(API.getCustomer, { initData: initData(), customer_id: id }); }
  function updateCustomer(id, patch) {
    var body = { initData: initData(), customer_id: id };
    if (patch && typeof patch === 'object') {
      if (typeof patch.marketing_consent === 'boolean') body.marketing_consent = patch.marketing_consent;
      if (typeof patch.name === 'string') body.name = patch.name;
      if (typeof patch.phone === 'string') body.phone = patch.phone;
      if (typeof patch.discount_pct === 'number') body.discount_pct = patch.discount_pct;
    }
    return apiCall(API.updateCustomer, body);
  }
  function loadReviews() { return apiCall(API.listReviews, { initData: initData() }); }
  function updateReview(reviewId, patch) {
    var body = { initData: initData(), review_id: reviewId };
    if (patch && typeof patch === 'object') {
      if (typeof patch.status === 'string') body.status = patch.status;
      if (typeof patch.reply === 'string') body.reply = patch.reply;
    }
    return apiCall(API.updateReview, body);
  }
  // Чтение меню напрямую из menu_data (anon имеет SELECT — как в miniapp/supabase.js).
  function loadMenu() {
    if (MOCK) return Promise.resolve({ ok: false, payload: null });
    return new Promise(function (resolve) {
      var url = SUPABASE_URL + '/rest/v1/menu_data?id=eq.1&select=payload';
      fetch(url, {
        cache: 'no-store',
        headers: { apikey: ANON_KEY, Authorization: 'Bearer ' + ANON_KEY },
      }).then(function (r) {
        return r.json().catch(function () { return []; });
      }).then(function (rows) {
        var payload = (Array.isArray(rows) && rows.length && rows[0] && rows[0].payload) ? rows[0].payload : null;
        resolve({ ok: !!payload, payload: payload });
      }).catch(function () {
        resolve({ ok: false, payload: null });
      });
    });
  }
  function updateDishNew(dishId, patch) {
    var body = { initData: initData(), dish_id: dishId };
    if (patch && typeof patch === 'object') {
      if (typeof patch.new === 'boolean') body.new = patch.new;
      if (typeof patch.new_from === 'string') body.new_from = patch.new_from;
      if (typeof patch.new_days === 'number') body.new_days = patch.new_days;
    }
    return apiCall(API.updateDishNew, body);
  }
  // Полное управление меню (добавление/редактирование/удаление блюд, категории,
  // фото в Supabase Storage, наличие) — Edge Function manage-menu под service_role.
  function manageMenu(action, payload) {
    var body = { initData: initData(), action: action };
    if (payload && typeof payload === 'object') {
      Object.keys(payload).forEach(function (k) { body[k] = payload[k]; });
    }
    return apiCall(API.manageMenu, body);
  }
  function loadBannersAdmin() { return apiCall(API.listBannersAdmin, { initData: initData() }); }
  function saveBanner(payload) {
    var body = { initData: initData() };
    if (payload && typeof payload === 'object') {
      if (typeof payload.id === 'string') body.id = payload.id;
      if (typeof payload.title === 'string') body.title = payload.title;
      if (typeof payload.description === 'string') body.description = payload.description;
      if (typeof payload.photo === 'string') body.photo = payload.photo;
      if (typeof payload.button_text === 'string') body.button_text = payload.button_text;
      if (typeof payload.action_type === 'string') body.action_type = payload.action_type;
      if (typeof payload.action_target === 'string') body.action_target = payload.action_target;
      if (typeof payload.active === 'boolean') body.active = payload.active;
      if (typeof payload.start_date === 'string') body.start_date = payload.start_date;
      if (typeof payload.end_date === 'string') body.end_date = payload.end_date;
      if (typeof payload.sort_order === 'number') body.sort_order = payload.sort_order;
    }
    return apiCall(API.saveBanner, body);
  }
  function deleteBanner(id) {
    return apiCall(API.deleteBanner, { initData: initData(), id: id });
  }
  function loadCampaignsAdmin() { return apiCall(API.listCampaigns, { initData: initData() }); }
  function saveCampaign(payload) {
    var body = { initData: initData() };
    if (payload && typeof payload === 'object') {
      if (typeof payload.id === 'string') body.id = payload.id;
      if (typeof payload.name === 'string') body.name = payload.name;
      if (typeof payload.message === 'string') body.message = payload.message;
      if (typeof payload.days_inactive === 'number') body.days_inactive = payload.days_inactive;
      if (typeof payload.frequency_hours === 'number') body.frequency_hours = payload.frequency_hours;
      if (typeof payload.segment === 'string') body.segment = payload.segment;
      if (typeof payload.active === 'boolean') body.active = payload.active;
      if (typeof payload.sort_order === 'number') body.sort_order = payload.sort_order;
    }
    return apiCall(API.saveCampaign, body);
  }
  function deleteCampaign(id) {
    return apiCall(API.deleteCampaign, { initData: initData(), id: id });
  }
  function runCampaigns(mode) {
    return apiCall(API.runCampaigns, { initData: initData(), mode: mode });
  }
  function campaignTest(campaignId) {
    var body = { initData: initData() };
    if (campaignId) body.campaign_id = campaignId;
    return apiCall(API.campaignTest, body);
  }
  function loadAnalytics() {
    var body = { initData: initData() };
    if (state.anaFrom) body.from = state.anaFrom;
    if (state.anaTo) body.to = state.anaTo;
    return apiCall(API.getAnalytics, body);
  }
  function loadDiscount() { return apiCall(API.getDiscount, { initData: initData() }); }
  function saveDiscount(payload) {
    var body = { initData: initData() };
    if (payload && typeof payload === 'object') {
      if (typeof payload.enabled === 'boolean') body.enabled = payload.enabled;
      if (typeof payload.percent === 'number') body.percent = payload.percent;
    }
    return apiCall(API.saveDiscount, body);
  }
  function loadDessertShowcase() { return apiCall(API.getDessertShowcase, { initData: initData() }); }
  function saveDessertShowcase(payload) {
    var body = { initData: initData() };
    if (payload && typeof payload === 'object') {
      if (typeof payload.action === 'string') body.action = payload.action;
      if (Array.isArray(payload.photos)) body.photos = payload.photos;
      if (typeof payload.index === 'number') body.index = payload.index;
      if (typeof payload.photo === 'string') body.photo = payload.photo;
    }
    return apiCall(API.saveDessertShowcase, body);
  }

  /* ---------- Vanilla Chat api ---------- */
  function loadChatThreads() {
    return apiCall(API.getOrderMessages, { initData: initData() });
  }
  function chatGetMessages(orderId, opts) {
    var body = { initData: initData(), order_id: orderId };
    if (opts && typeof opts === 'object') {
      if (typeof opts.before === 'string') body.before = opts.before;
      if (typeof opts.limit === 'number') body.limit = opts.limit;
    }
    return apiCall(API.getOrderMessages, body);
  }
  function chatSendMessage(payload) {
    var body = { initData: initData(), via: 'admin', order_id: payload.order_id, message_type: payload.message_type };
    if (typeof payload.text === 'string') body.text = payload.text;
    if (typeof payload.file === 'string') body.file = payload.file;
    if (typeof payload.mime === 'string') body.mime = payload.mime;
    if (typeof payload.client_token === 'string') body.client_token = payload.client_token;
    return apiCall(API.sendMessage, body);
  }
  function chatMarkRead(orderId) {
    return apiCall(API.markMessagesRead, { initData: initData(), order_id: orderId });
  }

  function chatTokenRequest() {
    return apiCall(API.chatToken, { initData: initData() }).then(function (res) {
      if (res && res.ok && res.data && res.data.token) return { ok: true, token: res.data.token };
      return { ok: false, token: '' };
    }).catch(function () { return { ok: false, token: '' }; });
  }

  /* ---------- toast ---------- */
  function toast(msg, type) {
    var box = document.getElementById('toasts');
    if (!box) return;
    var t = document.createElement('div');
    t.className = 'toast' + (type ? ' ' + type : '');
    t.textContent = msg;
    box.appendChild(t);
    setTimeout(function () {
      t.style.opacity = '0';
      t.style.transition = 'opacity 0.3s';
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 300);
    }, 2600);
  }

  // Копирование в буфер обмена с фолбэком для WebView без clipboard API.
  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      toast(ok ? 'Телефон скопирован' : 'Не удалось скопировать', ok ? 'ok' : 'error');
    } catch (e) { toast('Не удалось скопировать', 'error'); }
  }

  /* ---------- inline delete confirm ----------
     window.confirm не работает в Telegram WebView, поэтому делаем
     двухшаговое подтверждение прямо на кнопке: первый тап вооружает,
     второй — выполняет удаление. */
  function armDelete(btn, onConfirm, confirmLabel) {
    if (!btn) return;
    var label = confirmLabel || 'Точно удалить?';
    var hasIcon = !!btn.querySelector('svg');
    if (btn.getAttribute('data-armed') === '1') {
      btn.removeAttribute('data-armed');
      btn.classList.remove('armed');
      if (btn._armTimer) { clearTimeout(btn._armTimer); btn._armTimer = null; }
      onConfirm();
      return;
    }
    btn.setAttribute('data-armed', '1');
    btn.classList.add('armed');
    if (hasIcon) {
      var origHtml = btn.getAttribute('data-orig-html');
      if (!origHtml) { origHtml = btn.innerHTML; btn.setAttribute('data-orig-html', origHtml); }
      btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
    } else {
      btn.setAttribute('data-orig', btn.textContent);
      btn.textContent = label;
    }
    if (btn._armTimer) clearTimeout(btn._armTimer);
    btn._armTimer = setTimeout(function () {
      btn.removeAttribute('data-armed');
      btn.classList.remove('armed');
      if (hasIcon && btn.getAttribute('data-orig-html')) {
        btn.innerHTML = btn.getAttribute('data-orig-html');
      } else {
        btn.textContent = btn.getAttribute('data-orig') || 'Удалить';
      }
      btn._armTimer = null;
    }, 3500);
  }

  /* ---------- gate ---------- */
  function showGate(html, retry) {
    var gate = document.getElementById('gate');
    var txt = document.getElementById('gate-text');
    var btn = document.getElementById('gate-retry');
    if (gate) gate.hidden = false;
    if (txt) txt.innerHTML = html;
    if (btn) btn.hidden = !retry;
  }
  function hideGate() {
    var gate = document.getElementById('gate');
    var app = document.getElementById('app');
    if (gate) gate.hidden = true;
    if (app) app.hidden = false;
  }

  /* ---------- navigation ---------- */
  // Валидные разделы админки. Используются для hash-маршрутизации (#orders, #menu, ...).
  var SECTIONS = ['orders', 'messages', 'menu', 'banks', 'customers', 'reviews', 'banners', 'campaigns', 'analytics', 'discount', 'dessert-showcase'];

  // Читает раздел из window.location.hash (admin.html#<section>). null — hash не валиден.
  function hashSection() {
    try {
      var h = String(window.location.hash || '').replace(/^#\/?/, '');
      h = h.split('?')[0].split('&')[0].trim();
      return SECTIONS.indexOf(h) >= 0 ? h : null;
    } catch (e) { return null; }
  }

  // Пишет раздел в hash без перезагрузки. replace=true → replaceState (не плодим записи истории).
  function writeHash(name, replace) {
    try {
      var url = '#' + name;
      if (replace) history.replaceState(null, '', url);
      else history.pushState(null, '', url);
    } catch (e) {
      try { window.location.hash = name; } catch (e2) { /* ignore */ }
    }
  }

  // Рендер раздела. recordHistory=false — возврат назад (не пушим in-memory историю).
  function applySection(name, recordHistory) {
    if (SECTIONS.indexOf(name) < 0) name = 'orders';
    if (recordHistory !== false && name !== state.section) {
      state.sectionHistory.push(state.section);
      if (state.sectionHistory.length > 20) state.sectionHistory.shift();
    }
    state.section = name;
    document.querySelectorAll('.nav-item[data-section]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-section') === name);
    });
    document.querySelectorAll('.section').forEach(function (s) {
      s.classList.toggle('active', s.id === 'section-' + name);
    });
    var titles = {
      orders: ['Заказы', 'Управление заказами и статусами приготовления'],
      messages: ['Сообщения', 'Переписка с клиентами по заказам'],
      menu: ['Меню', 'Блюда, категории, цены и значок «Новинка»'],
      banks: ['Банки', 'Реквизиты и инструкции для онлайн-оплаты'],
      customers: ['Клиенты', 'Клиентская база, история заказов и согласие на рассылку'],
      reviews: ['Отзывы', 'Модерация отзывов, ответы клиентам и статистика оценок'],
      banners: ['Баннеры', 'Рекламные баннеры на главной: фото, действие, даты и статистика'],
      campaigns: ['Рассылки', 'Цепочка возвращения клиентов: сроки, текст, сегменты и история'],
      analytics: ['Аналитика', 'Клиенты, продажи, повторные покупки и возвращение после рассылок'],
      discount: ['Скидки', 'Глобальная скидка для всех заказов — включается одним переключателем'],
      'dessert-showcase': ['Витрина десертов', 'Ежедневная витрина десертов «Десерты сегодня»'],
    };
    var t = titles[name] || titles.orders;
    document.getElementById('page-title').textContent = t[0];
    document.getElementById('page-subtitle').textContent = t[1];
    syncBackButton();
  }

  // Переход вперёд (клик по пункту меню): фиксируем in-memory историю и пишем hash (pushState).
  function setSection(name) {
    if (SECTIONS.indexOf(name) < 0) name = 'orders';
    applySection(name, true);
    writeHash(name, false);
  }

  /* ---------- filters ---------- */
  var FILTERS = [
    { key: 'all', label: 'Все' },
    { key: 'new', label: 'Новые' },
    { key: 'active', label: 'В работе' },
    { key: 'done', label: 'Завершённые' },
    { key: 'canceled', label: 'Отменённые' },
  ];
  function inFilter(order, key) {
    if (key === 'all') return true;
    if (key === 'active') return ['new', 'accepted', 'cooking', 'ready', 'delivering'].indexOf(order.status) !== -1;
    return order.status === key;
  }
  function renderFilters() {
    var el = document.getElementById('filters');
    if (!el) return;
    el.innerHTML = FILTERS.map(function (f) {
      var cnt = state.orders.filter(function (o) { return inFilter(o, f.key); }).length;
      return '<button class="filter-btn' + (state.filter === f.key ? ' active' : '') + '" type="button" data-filter="' + f.key + '">' +
        f.label + ' <span class="cnt">' + cnt + '</span></button>';
    }).join('');
  }

  /* ---------- orders ---------- */
  function nextActions(order) {
    if (order.status === 'done' || order.status === 'canceled') return [];
    var type = order.delivery_type === 'pickup' ? 'pickup' : 'delivery';
    var candidates = NEXT[order.status] || ['accepted'];
    return candidates.filter(function (s) {
      if (s === 'ready' && type !== 'pickup') return false;
      if (s === 'delivering' && type !== 'delivery') return false;
      return true;
    });
  }

  function orderCard(order, isNew) {
    var st = statusInfo(order.status);
    var editable = order.status !== 'done' && order.status !== 'canceled';
    var items = (order.items || []).map(function (it) {
      var controls = '';
      if (editable && it.id) {
        controls =
          '<span class="oc-qty">' +
            '<button class="qbtn" type="button" data-qty-dec="' + esc(it.id) + '" title="Уменьшить">−</button>' +
            '<b>' + (Number(it.qty) || 1) + '</b>' +
            '<button class="qbtn" type="button" data-qty-inc="' + esc(it.id) + '" title="Увеличить">+</button>' +
          '</span>' +
          '<button class="qbtn rm" type="button" data-item-rm="' + esc(it.id) + '" title="Удалить позицию">✕</button>';
      }
      return '<div class="oc-item">' +
        '<span class="oi-name">' + esc(it.name) +
          '<span class="q">' + (Number(it.qty) || 1) + ' × ' + fmtPrice(it.price) + '</span></span>' +
        controls +
        '<span class="sum">' + fmtPrice((Number(it.qty) || 1) * (Number(it.price) || 0)) + '</span></div>';
    }).join('');

    var tags = '';
    tags += '<span class="tag">' + (order.delivery_type === 'pickup' ? 'Самовывоз' : 'Доставка') + '</span>';
    tags += '<span class="tag">' + (order.payment_method === 'transfer' ? 'Перевод' : 'Наличные') + '</span>';
    if (order.payment_method === 'transfer' && order.bank) {
      tags += '<span class="tag bank">' + esc(order.bank) + '</span>';
    }
    if (order.delivery_type === 'delivery' && order.address) {
      tags += '<span class="tag">' + esc(order.address) + '</span>';
    }

    var actions = nextActions(order);
    var actionHtml = '';
    if (!actions.length && order.status !== 'done' && order.status !== 'canceled') {
      actionHtml = '<span class="foot-hint">Нет доступных действий</span>';
    }
    actions.forEach(function (s) {
      var info = statusInfo(s);
      var cls = 'act-btn';
      if (s === 'accepted') cls += ' gold';
      else if (s === 'done') cls += ' green';
      else cls += ' ghost';
      actionHtml += '<button class="' + cls + '" type="button" data-order-id="' + esc(order.id) + '" data-status="' + s + '">' +
        info.label + '</button>';
    });
    if (order.status !== 'done' && order.status !== 'canceled') {
      actionHtml += '<button class="act-btn danger" type="button" data-order-id="' + esc(order.id) + '" data-status="canceled">Отменить</button>';
    }

    // Универсальные кнопки: переписка и состав заказа.
    var utilHtml =
      '<button class="act-btn chat" type="button" data-chat-order-id="' + esc(order.id) + '">💬 Написать клиенту</button>' +
      (editable ? '<button class="act-btn edit" type="button" data-edit-order="' + esc(order.id) + '">✎ Изменить</button>' : '');

    var comment = order.comment
      ? '<div class="oc-comment">«' + esc(order.comment) + '»</div>'
      : '';

    var feeRow = '';
    if (order.delivery_type !== 'pickup') {
      feeRow = '<div class="oc-fee">' +
        '<label class="fee-label" for="fee-' + esc(order.id) + '">Доставка</label>' +
        '<input class="fee-input" id="fee-' + esc(order.id) + '" type="number" inputmode="decimal" min="0" step="1" value="' + (order.delivery_fee != null && order.delivery_fee !== '' ? esc(String(order.delivery_fee)) : '') + '" placeholder="0" data-fee-order-id="' + esc(order.id) + '">' +
        '<button class="fee-save" type="button" data-fee-save="' + esc(order.id) + '">Сохранить</button>' +
      '</div>';
    }

    return '<article class="order-card' + (isNew ? ' is-new' : '') + '" data-id="' + esc(order.id) + '">' +
      '<div class="oc-head">' +
        '<div class="oc-left">' +
          '<span class="order-num">#' + esc(String(order.id).slice(0, 8)) + '</span>' +
          (isNew ? '<span class="new-flag">новый</span>' : '') +
          '<span class="status-pill ' + st.cls + '">' + st.label + '</span>' +
        '</div>' +
        '<span class="oc-time">' + fmtTime(order.status_updated_at || order.created_at) + '</span>' +
      '</div>' +
      '<div class="oc-body">' +
        '<div class="oc-contact">' +
          '<span class="name">' + esc(order.contact_name || '—') + '</span>' +
          (order.contact_phone
            ? '<span class="phone-line">' +
                '<a class="phone" href="tel:' + esc(order.contact_phone) + '">' + esc(order.contact_phone) + '</a>' +
                '<button class="copy-btn" type="button" data-copy-phone="' + esc(order.contact_phone) + '" title="Скопировать телефон" aria-label="Скопировать телефон">' +
                  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>' +
                '</button>' +
              '</span>'
            : '<span class="phone muted">без телефона</span>') +
        '</div>' +
        '<div class="oc-tags">' + tags + '</div>' +
        '<div class="oc-items">' + (items || '<div class="oc-item">Состав недоступен</div>') + comment + '</div>' +
        feeRow +
        '<div class="oc-total"><span>Итого' + (order.delivery_fee ? ' (+ доставка)' : '') + '</span><b>' + fmtPrice(Number(order.total) + Number(order.delivery_fee || 0)) + '</b></div>' +
      '</div>' +
      '<div class="oc-foot">' + (actionHtml || '<span class="foot-hint">Заказ в финальном статусе</span>') + '<span class="oc-util">' + utilHtml + '</span></div>' +
    '</article>';
  }

  function applyOrders(orders) {
    var newIds = {};
    if (!state.firstLoad) {
      orders.forEach(function (o) {
        if (!state.seenIds[o.id]) newIds[o.id] = true;
      });
    }
    state.seenIds = {};
    orders.forEach(function (o) { state.seenIds[o.id] = true; });
    state.firstLoad = false;
    state.orders = orders;
    state.newIds = newIds;
    renderOrders();
    // Подсветка новых заказов гаснет через 15 секунд.
    if (Object.keys(newIds).length) {
      setTimeout(function () {
        if (!state.newIds) return;
        state.newIds = {};
        renderOrders();
      }, 15000);
    }
  }

  // Сводка по заказам на сегодня: новые, в работе, завершённые и выручка.
  function renderOrdersStats() {
    var el = document.getElementById('orders-stats');
    if (!el) return;
    var today = localDay(new Date().toISOString());
    var stats = { all: state.orders.length, new: 0, active: 0, done: 0, revenue: 0 };
    state.orders.forEach(function (o) {
      if (o.status === 'new') stats.new++;
      if (['new', 'accepted', 'cooking', 'ready', 'delivering'].indexOf(o.status) !== -1) stats.active++;
      if (o.status === 'done') stats.done++;
      if (localDay(o.created_at) === today && o.status !== 'canceled') {
        stats.revenue += Number(o.total) + Number(o.delivery_fee || 0);
      }
    });
    var cards = [
      { label: 'Всего заказов', value: stats.all, tone: 'plain' },
      { label: 'Новых', value: stats.new, tone: 'gold' },
      { label: 'В работе', value: stats.active, tone: 'accent' },
      { label: 'Завершено', value: stats.done, tone: 'ok' },
      { label: 'Выручка за сегодня', value: fmtPrice(stats.revenue), tone: 'plain' },
    ];
    el.innerHTML = cards.map(function (c) {
      return '<div class="os-stat' + (c.tone && c.tone !== 'plain' ? ' os-' + c.tone : '') + '">' +
        '<span>' + esc(c.label) + '</span><b>' + c.value + '</b></div>';
    }).join('');
  }

  function renderOrders() {
    var el = document.getElementById('orders-list');
    if (!el) return;
    var list = state.orders.filter(function (o) { return inFilter(o, state.filter); });
    document.getElementById('orders-count').textContent = state.orders.length;
    renderOrdersStats();
    renderFilters();
    if (!list.length) {
      el.innerHTML = '<div class="empty"><div class="big"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2h12l2 4v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6z"/><path d="M4 6h16"/><path d="M9 11h6"/></svg></div><b>Заказов нет</b><p>Здесь появятся заказы ваших клиентов.</p></div>';
      return;
    }
    el.innerHTML = list.map(function (o) { return orderCard(o, !!state.newIds[o.id]); }).join('');
  }

  function handleStatusClick(orderId, status, btn) {
    if (!orderId || !status) return;
    if (state.pendingStatus[orderId]) return; // защита от повторных нажатий
    // Отмена заказа — необратимое действие с уведомлением клиента:
    // используем двухшаговое подтверждение вместо window.confirm (не работает в Telegram WebView).
    if (status === 'canceled') {
      armDelete(btn, function () { doSetStatus(orderId, status); }, 'Точно отменить?');
      return;
    }
    doSetStatus(orderId, status);
  }

  function doSetStatus(orderId, status) {
    if (state.pendingStatus[orderId]) return;
    state.pendingStatus[orderId] = true;
    setStatus(orderId, status).then(function (res) {
      state.pendingStatus[orderId] = false;
      if (res.ok) {
        var o = state.orders.filter(function (x) { return x.id === orderId; })[0];
        if (o) {
          o.status = status;
          o.status_updated_at = new Date().toISOString();
        }
        renderOrders();
        var unchanged = res.data && res.data.unchanged;
        toast(unchanged
          ? 'Статус уже установлен'
          : 'Статус: ' + statusInfo(status).label + ' — клиент уведомлён', 'ok');
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось обновить: ' + err, 'error');
      }
    });
  }

  /* ---------- Редактирование состава заказа ---------- */

  function openChatFromOrder(orderId) {
    if (!orderId) return;
    // Пожелание владельца: переписка с клиентом идёт в Telegram, а не во встроенном чате сайта.
    var tg = chatTelegramIdForOrder(orderId);
    if (tg && openTelegramChatWithUser(tg)) return;
    // Если у клиента нет Telegram ID — открываем встроенный чат сайта как запасной вариант.
    setSection('messages');
    requestAnimationFrame(function () { openChatThread(orderId); });
  }

  function findOrder(orderId) {
    return state.orders.filter(function (x) { return x.id === orderId; })[0] || null;
  }

  function openOrderEdit(orderId) {
    var o = findOrder(orderId);
    if (!o) { toast('Заказ не найден', 'error'); return; }
    state.editOrderId = orderId;
    state.oeSearch = '';
    state.oeBusy = false;
    var title = document.getElementById('order-edit-title');
    if (title) title.textContent = 'Заказ #' + String(orderId).slice(0, 8);
    var comment = document.getElementById('oe-comment');
    if (comment) comment.value = o.comment || '';
    var search = document.getElementById('oe-dish-search');
    if (search) search.value = '';
    renderOeDishes();
    var modal = document.getElementById('order-edit-modal');
    if (modal) modal.hidden = false;
  }

  function closeOrderEdit() {
    state.editOrderId = null;
    var modal = document.getElementById('order-edit-modal');
    if (modal) modal.hidden = true;
  }

  function oeDishes() {
    var q = (state.oeSearch || '').trim().toLowerCase();
    var list = flatMenu().filter(function (it) { return it.dish.available !== false; });
    if (q) list = list.filter(function (it) {
      return (it.dish.name || '').toLowerCase().indexOf(q) !== -1 ||
        (it.dish.id || '').toLowerCase().indexOf(q) !== -1;
    });
    return list.slice(0, 40);
  }

  function renderOeDishes() {
    var el = document.getElementById('oe-dishes');
    if (!el) return;
    var list = oeDishes();
    if (!list.length) {
      el.innerHTML = '<div class="oe-empty">Ничего не найдено</div>';
      return;
    }
    el.innerHTML = list.map(function (it) {
      return '<button class="oe-dish" type="button" data-oe-add="' + esc(it.dish.id) + '">' +
        '<span>' + esc(it.dish.name) + '</span><b>' + fmtPrice(parsePrice(it.dish.price)) + '</b></button>';
    }).join('');
  }

  function parsePrice(v) {
    if (typeof v === 'number' && isFinite(v)) return v;
    if (typeof v !== 'string') return 0;
    var m = v.replace(/\s/g, '').match(/(\d+(?:\.\d+)?)/);
    return m ? Number(m[1]) || 0 : 0;
  }

  function oeAddDish(dishId) {
    if (!state.editOrderId || state.oeBusy) return;
    state.oeBusy = true;
    editOrder(state.editOrderId, { action: 'add_item', dish_id: dishId, qty: 1 }).then(function (res) {
      state.oeBusy = false;
      if (res.ok) {
        refreshOrdersOnly();
        toast('Позиция добавлена', 'ok');
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось добавить: ' + err, 'error');
      }
    });
  }

  function oeSaveComment() {
    if (!state.editOrderId || state.oeBusy) return;
    var comment = document.getElementById('oe-comment');
    var text = comment ? comment.value.trim() : '';
    state.oeBusy = true;
    editOrder(state.editOrderId, { action: 'change_comment', comment: text }).then(function (res) {
      state.oeBusy = false;
      if (res.ok) {
        var o = findOrder(state.editOrderId);
        if (o) o.comment = text || null;
        renderOrders();
        toast('Комментарий сохранён', 'ok');
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось сохранить: ' + err, 'error');
      }
    });
  }

  function doChangeQty(orderId, itemId, delta) {
    var o = findOrder(orderId);
    if (!o) return;
    var it = (o.items || []).filter(function (x) { return x.id === itemId; })[0];
    if (!it) return;
    var next = Math.max(1, (Number(it.qty) || 1) + delta);
    if (next === (Number(it.qty) || 1)) return;
    it.qty = next;
    renderOrders();
    editOrder(orderId, { action: 'change_qty', item_id: itemId, qty: next }).then(function (res) {
      if (res.ok) {
        var o2 = findOrder(orderId);
        if (o2) o2.total = res.data.total;
        renderOrders();
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast('Не удалось изменить количество: ' + err, 'error');
        refreshOrdersOnly();
      }
    });
  }

  function doRemoveItem(orderId, itemId) {
    var o = findOrder(orderId);
    if (!o) return;
    var it = (o.items || []).filter(function (x) { return x.id === itemId; })[0];
    if (!it) return;
    // Двухшаговое подтверждение: удаление позиции необратимо для состава заказа.
    var btn = document.querySelector('[data-item-rm="' + itemId + '"]');
    armDelete(btn || null, function () {
      o.items = (o.items || []).filter(function (x) { return x.id !== itemId; });
      renderOrders();
      editOrder(orderId, { action: 'remove_item', item_id: itemId }).then(function (res) {
        if (res.ok) {
          var o2 = findOrder(orderId);
          if (o2) o2.total = res.data.total;
          renderOrders();
          toast('Позиция удалена', 'ok');
        } else {
          var err = res.data && res.data.error ? res.data.error : 'Ошибка';
          toast('Не удалось удалить: ' + err, 'error');
          refreshOrdersOnly();
        }
      });
    }, 'Удалить позицию?');
  }

  function refreshOrdersOnly() {
    loadOrders().then(function (res) {
      if (res.ok && res.orders) {
        state.orders = res.orders;
        renderOrders();
      }
    }).catch(function () { /* ignore */ });
  }

  /* ---------- banks ---------- */
  function bankCard(b, idx) {
    return '<div class="bank-card' + (b.active === false ? ' off' : '') + '">' +
      '<div class="bank-head">' +
        '<span class="bank-name">' + esc(b.name) + '</span>' +
        '<label class="bank-toggle" title="Показывать клиентам">' +
          '<input type="checkbox" data-bank-toggle="' + idx + '"' + (b.active === false ? '' : ' checked') + '>' +
          '<span class="toggle-track"></span>' +
        '</label>' +
      '</div>' +
      '<div>' +
        '<div class="bank-field-title">Реквизиты</div>' +
        '<div class="bank-mono' + (b.requisites ? '' : ' muted') + '">' + (esc(b.requisites) || 'Реквизиты не заполнены') + '</div>' +
      '</div>' +
      '<div>' +
        '<div class="bank-field-title">Инструкция</div>' +
        '<div class="bank-inst">' + (esc(b.instructions) || '—') + '</div>' +
      '</div>' +
      '<div class="bank-actions">' +
        '<button class="act-btn ghost" type="button" data-bank-edit="' + idx + '">Изменить</button>' +
        '<button class="act-btn danger" type="button" data-bank-del="' + idx + '">Удалить</button>' +
      '</div>' +
    '</div>';
  }

  function renderBanks() {
    var el = document.getElementById('banks-list');
    if (!el) return;
    if (!state.banks.length) {
      el.innerHTML = '<div class="empty" style="grid-column:1/-1"><div class="big"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/><path d="M6 15h4"/></svg></div><b>Банки не добавлены</b><p>Добавьте банк, реквизиты и инструкцию — клиенты увидят их при оплате переводом.</p></div>';
      return;
    }
    el.innerHTML = state.banks.map(bankCard).join('');
  }

  function openBankModal(idx) {
    var b = (idx === null || idx === undefined) ? null : state.banks[idx];
    state.editingBankId = idx;
    document.getElementById('bank-modal-title').textContent = b ? 'Изменить банк' : 'Добавить банк';
    document.getElementById('bank-name').value = b ? b.name : '';
    document.getElementById('bank-req').value = b ? (b.requisites || '') : '';
    document.getElementById('bank-inst').value = b ? (b.instructions || '') : '';
    document.getElementById('bank-active').checked = b ? b.active !== false : true;
    document.getElementById('bank-modal').hidden = false;
    syncBackButton();
    setTimeout(function () { document.getElementById('bank-name').focus(); }, 30);
  }
  function closeBankModal() {
    document.getElementById('bank-modal').hidden = true;
    state.editingBankId = null;
    syncBackButton();
  }

  function submitBankModal() {
    var name = document.getElementById('bank-name').value.trim();
    var req = document.getElementById('bank-req').value.trim();
    var inst = document.getElementById('bank-inst').value.trim();
    var active = document.getElementById('bank-active').checked;
    if (!name) { toast('Укажите название банка', 'error'); return; }

    var saveBtn = document.getElementById('bank-save');
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Сохранение…'; }

    // Собираем новый список, не трогая state до успешного сохранения.
    var next = state.banks.map(function (b) { return b; });
    if (state.editingBankId === null || state.editingBankId === undefined) {
      next.push({ id: 'bank-' + Date.now().toString(36), name: name, requisites: req, instructions: inst, active: active, sort: next.length });
    } else {
      next[state.editingBankId] = {
        id: next[state.editingBankId].id,
        name: name, requisites: req, instructions: inst, active: active,
        sort: next[state.editingBankId].sort,
      };
    }

    saveBanks(next).then(function (res) {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Сохранить изменения'; }
      if (res.ok) {
        state.banks = next;
        closeBankModal();
        renderBanks();
        toast('Настройки банков сохранены', 'ok');
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось сохранить: ' + err, 'error');
        // Форма остаётся открытой, введённые данные не теряются.
      }
    });
  }

  function persistBanks() {
    return saveBanks(state.banks).then(function (res) {
      if (res.ok) {
        renderBanks();
        toast('Настройки банков сохранены', 'ok');
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось сохранить: ' + err, 'error');
      }
      return res;
    });
  }

  /* ---------- customers ---------- */
  var CUST_SEGMENTS = [
    { key: 'all', label: 'Все' },
    { key: 'new', label: 'Новые' },
    { key: 'regular', label: 'Постоянные' },
    { key: 'inactive', label: 'Неактивные' },
  ];

  function fmtDate(iso) {
    if (!iso) return '—';
    try {
      var d = new Date(iso);
      var dd = String(d.getDate()).padStart(2, '0');
      var mo = String(d.getMonth() + 1).padStart(2, '0');
      return dd + '.' + mo + '.' + d.getFullYear();
    } catch (e) { return '—'; }
  }
  function daysAgo(iso) {
    if (!iso) return Infinity;
    var t = Date.now() - new Date(iso).getTime();
    return t / 86400000;
  }
  function custRegisteredDays(c) { return daysAgo(c.registered_at); }
  function custLastOrderDays(c) { return c.last_order_at ? daysAgo(c.last_order_at) : Infinity; }

  function matchSegment(c, seg) {
    if (seg === 'new') return custRegisteredDays(c) <= 14;
    if (seg === 'regular') return Number(c.completed_count || 0) >= 3;
    if (seg === 'inactive') return (Number(c.orders_count) || 0) > 0 && custLastOrderDays(c) > 30;
    return true;
  }

  // Базовая выборка: поиск + фильтр по дате регистрации + фильтр по последнему заказу.
  function baseCustomers() {
    var list = state.customers.slice();
    var q = state.cust.search.trim().toLowerCase();
    if (q) {
      list = list.filter(function (c) {
        return ((c.name || '') + ' ' + (c.phone || '') + ' ' + (c.telegram_id || '')).toLowerCase().indexOf(q) !== -1;
      });
    }
    if (state.cust.reg !== 'any') {
      var rd = Number(state.cust.reg);
      list = list.filter(function (c) { return custRegisteredDays(c) <= rd; });
    }
    if (state.cust.last === 'old') {
      list = list.filter(function (c) { return custLastOrderDays(c) > 30; });
    } else if (state.cust.last !== 'any') {
      var ld = Number(state.cust.last);
      list = list.filter(function (c) { return custLastOrderDays(c) <= ld; });
    }
    return list;
  }

  function filterCustomers() {
    var list = baseCustomers();
    if (state.cust.segment !== 'all') {
      var seg = state.cust.segment;
      list = list.filter(function (c) { return matchSegment(c, seg); });
    }
    var sort = state.cust.sort;
    list.sort(function (a, b) {
      if (sort === 'orders_desc') return (Number(b.orders_count) || 0) - (Number(a.orders_count) || 0);
      if (sort === 'spent_desc') return (Number(b.total_spent) || 0) - (Number(a.total_spent) || 0);
      if (sort === 'last_desc') return new Date(b.last_order_at || 0).getTime() - new Date(a.last_order_at || 0).getTime();
      if (sort === 'registered_asc') return new Date(a.registered_at || 0).getTime() - new Date(b.registered_at || 0).getTime();
      return new Date(b.registered_at || 0).getTime() - new Date(a.registered_at || 0).getTime();
    });
    return list;
  }

  function renderCustomerFilters() {
    var el = document.getElementById('cust-filters');
    if (!el) return;
    var base = baseCustomers();
    el.innerHTML = CUST_SEGMENTS.map(function (s) {
      var cnt = base.filter(function (c) { return matchSegment(c, s.key); }).length;
      return '<button class="filter-btn' + (state.cust.segment === s.key ? ' active' : '') + '" type="button" data-cust-segment="' + s.key + '">' +
        s.label + ' <span class="cnt">' + cnt + '</span></button>';
    }).join('');
  }

  function customerRow(c) {
    return '<tr class="cust-row" data-customer-id="' + esc(c.id) + '">' +
      '<td data-label="Клиент"><span class="cust-name">' + esc(c.name || 'Без имени') + '</span>' +
        (c.phone ? '<span class="cust-sub">' + esc(c.phone) + '</span>' : '<span class="cust-sub muted">без телефона</span>') + '</td>' +
      '<td data-label="Telegram ID">' + esc(c.telegram_id || '—') + '</td>' +
      '<td data-label="Регистрация">' + fmtDate(c.registered_at) + '</td>' +
      '<td data-label="Первая покупка">' + fmtDate(c.first_order_at) + '</td>' +
      '<td data-label="Последняя покупка">' + fmtDate(c.last_order_at) + '</td>' +
      '<td data-label="Завершено"><b>' + (Number(c.orders_count) || 0) + '</b></td>' +
      '<td data-label="Сумма покупок"><b>' + fmtPrice(c.total_spent) + '</b></td>' +
      '<td data-label="Скидка">' + (Number(c.discount_pct) > 0
        ? '<span class="status-pill done">' + Number(c.discount_pct) + '%</span>'
        : '<span class="muted">—</span>') + '</td>' +
      '<td data-label="Рассылка">' + (c.marketing_consent
        ? '<span class="status-pill done">Да</span>'
        : '<span class="status-pill canceled">Нет</span>') + '</td>' +
      '</tr>';
  }

  function renderCustomers() {
    var el = document.getElementById('customers-list');
    if (!el) return;
    var countEl = document.getElementById('customers-count');
    if (countEl) countEl.textContent = state.customers.length;
    renderCustomerFilters();

    var list = filterCustomers();
    if (!list.length) {
      el.innerHTML = '<div class="empty"><div class="big"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></div><b>Клиентов нет</b><p>Когда клиенты оформят заказ, они появятся здесь.</p></div>';
      return;
    }
    el.innerHTML = '<div class="cust-table-wrap"><table class="cust-table"><thead><tr>' +
      '<th>Клиент</th><th>Telegram ID</th><th>Регистрация</th><th>Первая покупка</th><th>Последняя покупка</th><th>Завершено</th><th>Сумма покупок</th><th>Скидка</th><th>Рассылка</th>' +
      '</tr></thead><tbody>' + list.map(customerRow).join('') + '</tbody></table></div>';
  }

  function renderCustomerDetail(c, orders) {
    var el = document.getElementById('customer-detail');
    if (!el) return;
    document.getElementById('customer-modal-title').textContent = c.name || 'Клиент';

    var orderHtml = orders.length ? orders.map(function (o) {
      var st = statusInfo(o.status);
      var n = (o.items || []).length;
      return '<div class="ch-row">' +
        '<span class="order-num">#' + esc(String(o.id).slice(0, 8)) + '</span>' +
        '<span class="status-pill ' + st.cls + '">' + st.label + '</span>' +
        '<span class="ch-date">' + fmtTime(o.created_at) + '</span>' +
        '<span class="ch-sum">' + fmtPrice(o.total) + (n ? ' · ' + n + ' поз.' : '') + '</span>' +
        (o.comment ? '<div class="ch-comment">«' + esc(o.comment) + '»</div>' : '') +
      '</div>';
    }).join('') : '<p class="muted">Заказов нет.</p>';

    el.innerHTML =
      '<div class="cd-head">' +
        '<div class="cd-avatar">' + esc((c.name || 'V').charAt(0).toUpperCase()) + '</div>' +
        '<div class="cd-id"><b>' + esc(c.name || 'Без имени') + '</b>' +
          '<span>' + (c.phone ? esc(c.phone) : 'телефон не указан') + '</span>' +
          '<span class="muted">Telegram ID: ' + esc(c.telegram_id || '—') + '</span>' +
        '</div>' +
      '</div>' +
      '<div class="cd-grid">' +
        '<div class="cd-stat"><span>Регистрация</span><b>' + fmtDate(c.registered_at) + '</b></div>' +
        '<div class="cd-stat"><span>Первая покупка</span><b>' + fmtDate(c.first_order_at) + '</b></div>' +
        '<div class="cd-stat"><span>Последняя покупка</span><b>' + fmtDate(c.last_completed_at) + '</b></div>' +
        '<div class="cd-stat"><span>Завершённых заказов</span><b>' + (Number(c.orders_count) || 0) + '</b></div>' +
        '<div class="cd-stat"><span>Сумма покупок</span><b>' + fmtPrice(c.total_spent) + '</b></div>' +
      '</div>' +
      '<div class="cd-discount">' +
        '<div class="cd-discount-head"><span>Персональная скидка</span><span class="muted">Применяется автоматически в корзине гостя</span></div>' +
        '<div class="cd-discount-row">' +
          '<input type="number" id="cust-discount" min="0" max="100" step="1" value="' + (Number(c.discount_pct) || 0) + '" />' +
          '<span>%</span>' +
          '<button class="btn-gold" type="button" id="cust-discount-save">Сохранить</button>' +
        '</div>' +
      '</div>' +
      '<label class="chk chk-consent"><input type="checkbox" id="cust-consent"' + (c.marketing_consent ? ' checked' : '') + '> Согласие на маркетинговые сообщения</label>' +
      '<h4 class="cd-h">История заказов</h4>' +
      '<div class="ch-list">' + orderHtml + '</div>';
  }

  function openCustomerModal(id) {
    if (!id) return;
    document.getElementById('customer-modal').hidden = false;
    syncBackButton();
    document.getElementById('customer-detail').innerHTML = '<div class="spinner"></div>';
    getCustomer(id).then(function (res) {
      if (res.ok && res.data && res.data.customer) {
        state.customer = res.data.customer;
        state.customerOrders = res.data.orders || [];
        renderCustomerDetail(res.data.customer, state.customerOrders);
      } else {
        document.getElementById('customer-detail').innerHTML = '<div class="empty"><b>Не удалось загрузить</b><p>' +
          esc(res.data && res.data.error ? res.data.error : 'Ошибка') + '</p></div>';
        if (res.http === 401 || res.http === 403) toast('Доступ запрещён', 'error');
      }
    }).catch(function () {
      document.getElementById('customer-detail').innerHTML = '<div class="empty"><b>Ошибка сети</b></div>';
    });
  }
  function closeCustomerModal() {
    document.getElementById('customer-modal').hidden = true;
    state.customer = null;
    syncBackButton();
  }
  function handleConsentToggle(checked) {
    if (!state.customer) return;
    updateCustomer(state.customer.id, { marketing_consent: checked }).then(function (res) {
      if (res.ok) {
        toast(checked ? 'Согласие включено' : 'Согласие отключено', 'ok');
        state.customers.forEach(function (c) { if (c.id === state.customer.id) c.marketing_consent = checked; });
        state.customer.marketing_consent = checked;
        renderCustomers();
      } else {
        toast('Не удалось сохранить', 'error');
        var cb = document.getElementById('cust-consent');
        if (cb) cb.checked = !checked;
      }
    });
  }

  function handleDiscountSave() {
    if (!state.customer) return;
    var inp = document.getElementById('cust-discount');
    var val = Number(inp && inp.value);
    if (!isFinite(val)) val = 0;
    val = Math.max(0, Math.min(100, Math.round(val)));
    var btn = document.getElementById('cust-discount-save');
    if (btn) btn.disabled = true;
    updateCustomer(state.customer.id, { discount_pct: val }).then(function (res) {
      if (res.ok) {
        toast('Скидка сохранена', 'ok');
        state.customers.forEach(function (c) { if (c.id === state.customer.id) c.discount_pct = val; });
        state.customer.discount_pct = val;
        renderCustomers();
        renderCustomerDetail(state.customer, state.customerOrders || []);
      } else {
        toast('Не удалось сохранить', 'error');
      }
      if (btn) btn.disabled = false;
    }).catch(function () {
      toast('Не удалось сохранить', 'error');
      if (btn) btn.disabled = false;
    });
  }

  /* ---------- reviews ---------- */
  var REVIEW_FILTERS = [
    { key: 'all', label: 'Все' },
    { key: 'new', label: 'Новые' },
    { key: 'positive', label: 'Положительные' },
    { key: 'negative', label: 'Негативные' },
    { key: 'approved', label: 'Одобренные' },
    { key: 'hidden', label: 'Скрытые' },
  ];
  var REVIEW_STATUS = {
    new: { label: 'Новый', cls: 'new' },
    approved: { label: 'Одобрен', cls: 'done' },
    hidden: { label: 'Скрыт', cls: 'canceled' },
  };

  function reviewStarsHtml(rating) {
    var out = '';
    for (var i = 1; i <= 5; i++) out += '<span class="rstar' + (i <= rating ? ' on' : '') + '">★</span>';
    return out;
  }
  function inReviewFilter(r, key) {
    if (key === 'all') return true;
    if (key === 'new') return r.status === 'new';
    if (key === 'positive') return Number(r.rating) >= 4;
    if (key === 'negative') return Number(r.rating) <= 2;
    if (key === 'approved') return r.status === 'approved';
    if (key === 'hidden') return r.status === 'hidden';
    return true;
  }
  function renderReviewFilters() {
    var el = document.getElementById('review-filters');
    if (!el) return;
    el.innerHTML = REVIEW_FILTERS.map(function (f) {
      var cnt = state.reviews.filter(function (r) { return inReviewFilter(r, f.key); }).length;
      return '<button class="filter-btn' + (state.reviewFilter === f.key ? ' active' : '') + '" type="button" data-review-filter="' + f.key + '">' +
        f.label + ' <span class="cnt">' + cnt + '</span></button>';
    }).join('');
  }
  function renderReviewStats() {
    var el = document.getElementById('reviews-stats');
    if (!el) return;
    var s = state.reviewStats || { total: 0, avg: 0, distribution: {} };
    var dist = s.distribution || {};
    function bar(n) {
      var cnt = Number(dist[String(n)]) || 0;
      var pct = s.total ? Math.round((cnt / s.total) * 100) : 0;
      return '<div class="rstat"><span>' + n + ' ★</span><div class="rstat-bar"><i style="width:' + pct + '%"></i></div><span>' + cnt + '</span></div>';
    }
    el.innerHTML =
      '<div class="rstat-main"><div class="rstat-avg">' + (s.avg || '—') + '</div>' +
        '<div class="rstat-meta"><b>' + s.total + '</b><span>средняя оценка</span></div></div>' +
      '<div class="rstat-dist">' + bar(5) + bar(4) + bar(3) + bar(2) + bar(1) + '</div>';
  }
  function reviewCard(r) {
    var st = REVIEW_STATUS[r.status] || REVIEW_STATUS.new;
    var orderId = r.order_short || String(r.order_id || '').slice(0, 8);
    return '<article class="review-card' + (r.status === 'new' ? ' is-new' : '') + '" data-review-id="' + esc(r.id) + '">' +
      '<div class="rc-head">' +
        '<span class="rc-stars">' + reviewStarsHtml(r.rating) + '</span>' +
        '<span class="status-pill ' + st.cls + '">' + st.label + '</span>' +
        '<span class="rc-time">' + fmtTime(r.created_at) + '</span>' +
      '</div>' +
      '<div class="rc-cust">' + esc(r.customer_name || 'Без имени') + (r.customer_phone ? ' · ' + esc(r.customer_phone) : '') + '</div>' +
      (r.comment ? '<p class="rc-text">' + esc(r.comment) + '</p>' : '<p class="rc-text muted">Без комментария</p>') +
      (r.photo ? '<img class="rc-photo" src="' + esc(r.photo) + '" alt="Фото отзыва" loading="lazy">' : '') +
      (r.admin_reply ? '<div class="rc-reply"><b>Мой ответ</b><p>' + esc(r.admin_reply) + '</p></div>' : '') +
      '<div class="rc-foot">' +
        '<span class="rc-order">Заказ #' + esc(orderId) + ' · ' + fmtPrice(r.order_total) + '</span>' +
        '<span class="rc-actions">' +
          (r.status !== 'approved' ? '<button class="act-btn green" type="button" data-review-action="approve">Одобрить</button>' : '') +
          (r.status !== 'hidden' ? '<button class="act-btn danger" type="button" data-review-action="hide">Скрыть</button>' : '') +
          '<button class="act-btn ghost" type="button" data-review-action="reply">Ответить</button>' +
        '</span>' +
      '</div>' +
    '</article>';
  }
  function renderReviews() {
    var el = document.getElementById('reviews-list');
    if (!el) return;
    document.getElementById('reviews-count').textContent = state.reviews.length;
    renderReviewStats();
    renderReviewFilters();
    var list = state.reviews.filter(function (r) { return inReviewFilter(r, state.reviewFilter); });
    if (!list.length) {
      el.innerHTML = '<div class="empty"><div class="big"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg></div><b>Отзывов нет</b><p>Отзывы клиентов появятся здесь после выполнения заказов.</p></div>';
      return;
    }
    el.innerHTML = list.map(reviewCard).join('');
  }

  function renderReviewDetail(r) {
    var el = document.getElementById('review-detail');
    if (!el) return;
    document.getElementById('review-modal-title').textContent = 'Отзыв #' + String(r.id).slice(0, 8);
    var st = REVIEW_STATUS[r.status] || REVIEW_STATUS.new;
    var orderId = r.order_short || String(r.order_id || '').slice(0, 8);
    var orderStatus = r.order_status ? statusInfo(r.order_status) : null;
    el.innerHTML =
      '<div class="rd-head">' +
        '<span class="rd-stars">' + reviewStarsHtml(r.rating) + '</span>' +
        '<span class="status-pill ' + st.cls + '">' + st.label + '</span>' +
      '</div>' +
      '<div class="rd-cust">' + esc(r.customer_name || 'Без имени') +
        (r.customer_phone ? ' · <a href="tel:' + esc(r.customer_phone) + '">' + esc(r.customer_phone) + '</a>' : '') + '</div>' +
      (r.comment ? '<p class="rd-text">' + esc(r.comment) + '</p>' : '<p class="rd-text muted">Без комментария</p>') +
      (r.photo ? '<img class="rd-photo" src="' + esc(r.photo) + '" alt="Фото отзыва">' : '') +
      '<div class="rd-order">' +
        '<span>Связанный заказ</span>' +
        '<b>#' + esc(orderId) + '</b>' +
        '<span>' + fmtTime(r.created_at) + ' · ' + fmtPrice(r.order_total) + '</span>' +
        (orderStatus ? '<span class="status-pill ' + orderStatus.cls + '">' + orderStatus.label + '</span>' : '') +
      '</div>' +
      '<label class="lbl" for="review-reply">Ответ клиенту</label>' +
      '<textarea id="review-reply" rows="3" maxlength="2000" placeholder="Ваш ответ будет виден под отзывом">' + esc(r.admin_reply || '') + '</textarea>' +
      '<div class="rd-actions">' +
        (r.status !== 'approved' ? '<button class="act-btn green" type="button" id="rd-approve">Одобрить</button>' : '') +
        (r.status !== 'hidden' ? '<button class="act-btn danger" type="button" id="rd-hide">Скрыть</button>' : '') +
        '<button class="act-btn gold" type="button" id="rd-save-reply">Сохранить ответ</button>' +
      '</div>';
  }
  function openReviewModal(id) {
    var r = state.reviews.filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    state.review = r;
    renderReviewDetail(r);
    document.getElementById('review-modal').hidden = false;
    syncBackButton();
  }
  function handleReviewAction(reviewId, action) {
    if (!reviewId) return;
    if (action === 'approve') setReviewStatus(reviewId, 'approved');
    else if (action === 'hide') setReviewStatus(reviewId, 'hidden');
    else if (action === 'reply') openReviewModal(reviewId);
  }
  function closeReviewModal() {
    document.getElementById('review-modal').hidden = true;
    state.review = null;
    syncBackButton();
  }
  function setReviewStatus(reviewId, status) {
    if (!reviewId) return;
    updateReview(reviewId, { status: status }).then(function (res) {
      if (res.ok) {
        state.reviews.forEach(function (r) {
          if (r.id === reviewId) { r.status = status; r.updated_at = new Date().toISOString(); }
        });
        if (state.review && state.review.id === reviewId) state.review.status = status;
        renderReviews();
        if (state.review && state.review.id === reviewId) renderReviewDetail(state.review);
        toast(status === 'approved' ? 'Отзыв одобрен' : 'Отзыв скрыт', 'ok');
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось обновить: ' + err, 'error');
      }
    });
  }
  function saveReviewReply() {
    if (!state.review) return;
    var text = document.getElementById('review-reply').value.trim();
    updateReview(state.review.id, { reply: text }).then(function (res) {
      if (res.ok) {
        var reply = (res.data && res.data.review && typeof res.data.review.admin_reply === 'string')
          ? res.data.review.admin_reply : (text || null);
        state.reviews.forEach(function (r) { if (r.id === state.review.id) { r.admin_reply = reply; r.updated_at = new Date().toISOString(); } });
        state.review.admin_reply = reply;
        renderReviews();
        renderReviewDetail(state.review);
        toast('Ответ сохранён', 'ok');
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось сохранить: ' + err, 'error');
      }
    });
  }

  /* ---------- menu / NEW ---------- */
  function pad2(n) { return String(n).padStart(2, '0'); }
  function localToday() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function fmtShortDate(s) {
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return s || '—';
    return s.slice(8, 10) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4);
  }
  function menuPhotoUrl(ref) {
    if (!ref) return '';
    if (String(ref).indexOf('data:') === 0) return ref;
    if (/^https?:\/\//.test(ref)) return ref;
    return 'https://vanilla-khujand.github.io/vanilla-pages/' + ref;
  }
  // Плоский список блюд с категориями (не меняем ID и не создаём копий — только ссылки).
  function flatMenu() {
    var out = [];
    if (!state.menu || !Array.isArray(state.menu.categories)) return out;
    state.menu.categories.forEach(function (c) {
      (c.dishes || []).forEach(function (d) {
        if (!d || !d.id) return;
        out.push({ dish: d, category: c });
      });
    });
    return out;
  }
  function findDish(dishId) {
    var found = null;
    flatMenu().forEach(function (it) { if (it.dish.id === dishId) found = it; });
    return found;
  }
  // Статус NEW для карточки админки (учитывает окно показа так же, как Mini App).
  function newStatus(d) {
    if (!d || d.new !== true) return null;
    var t = localToday();
    if (!d.new_until) return { cls: 'new', label: 'Новинка' };
    if (d.new_from && t < d.new_from) return { cls: 'new', label: 'Старт ' + fmtShortDate(d.new_from) };
    if (t > d.new_until) return { cls: 'canceled', label: 'Истекла ' + fmtShortDate(d.new_until) };
    return { cls: 'done', label: 'Активна до ' + fmtShortDate(d.new_until) };
  }
  function inMenuFilter(it) {
    if (state.menuFilter === 'new') return it.dish.new === true;
    return true;
  }
  function filteredMenu() {
    var list = flatMenu();
    var q = state.menuSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(function (it) {
        return ((it.dish.name || '') + ' ' + (it.dish.en || '') + ' ' + (it.category.title || '')).toLowerCase().indexOf(q) !== -1;
      });
    }
    return list.filter(inMenuFilter);
  }
  function renderMenuFilters() {
    var el = document.getElementById('menu-filters');
    if (!el) return;
    var all = flatMenu();
    var newCnt = all.filter(function (it) { return it.dish.new === true; }).length;
    var html = '<button class="filter-btn' + (state.menuFilter === 'all' ? ' active' : '') + '" type="button" data-menu-filter="all">Все <span class="cnt">' + all.length + '</span></button>';
    html += '<button class="filter-btn' + (state.menuFilter === 'new' ? ' active' : '') + '" type="button" data-menu-filter="new">Новинки <span class="cnt">' + newCnt + '</span></button>';
    el.innerHTML = html;
  }
  // Сводка по меню: сколько блюд, что в наличии/стоп-листе и сколько новинок.
  function renderMenuStats() {
    var el = document.getElementById('menu-stats');
    if (!el) return;
    var list = flatMenu();
    var total = list.length;
    var avail = list.filter(function (it) { return it.dish.available !== false; }).length;
    var stopped = total - avail;
    var newCnt = list.filter(function (it) { return it.dish.new === true; }).length;
    var cards = [
      { label: 'Блюд в меню', value: total, tone: 'plain' },
      { label: 'В наличии', value: avail, tone: 'ok' },
      { label: 'Стоп-лист', value: stopped, tone: stopped ? 'gold' : 'plain' },
      { label: 'Новинки', value: newCnt, tone: 'accent' }
    ];
    el.innerHTML = cards.map(function (c) {
      return '<div class="os-stat' + (c.tone && c.tone !== 'plain' ? ' os-' + c.tone : '') + '">' +
        '<span>' + esc(c.label) + '</span><b>' + c.value + '</b></div>';
    }).join('');
  }

  function menuCard(it) {
    var d = it.dish;
    var off = d.available === false;
    var ph = menuPhotoUrl(d.photo);
    var thumb = ph
      ? '<span class="md-photo" style="background-image:url(\'' + esc(ph) + '\')"></span>'
      : '<span class="md-photo md-photo-empty">' + esc((d.name || 'V').charAt(0).toUpperCase()) + '</span>';
    return '<div class="menu-dish-card' + (d.new === true ? ' is-new' : '') + '" data-dish-id="' + esc(d.id) + '">' +
      thumb +
      '<div class="md-body">' +
        '<div class="md-title"><b>' + esc(d.name) + '</b>' + (d.new === true ? '<span class="md-new-badge">NEW</span>' : '') + '</div>' +
        (it.category && it.category.title ? '<span class="md-cat">' + esc(it.category.title) + '</span>' : '') +
        '<div class="md-meta">' +
          '<span class="md-price">' + esc(d.price) + '</span>' +
          '<button class="status-pill ' + (off ? 'canceled' : 'ok') + ' md-avail" type="button" data-dish-avail="' + esc(d.id) + '">' + (off ? 'Нет в наличии' : 'В наличии') + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="md-actions">' +
        '<button class="md-edit-btn" type="button" data-dish-edit="' + esc(d.id) + '" aria-label="Изменить" title="Изменить">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>' +
        '</button>' +
        '<button class="md-del-btn" type="button" data-dish-del="' + esc(d.id) + '" aria-label="Удалить" title="Удалить">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>' +
        '</button>' +
      '</div>' +
    '</div>';
  }
  function renderMenu() {
    var el = document.getElementById('menu-dishes');
    if (!el) return;
    var newCount = document.getElementById('menu-new-count');
    if (newCount) newCount.textContent = flatMenu().filter(function (it) { return it.dish.new === true; }).length;
    renderMenuFilters();
    renderMenuStats();
    var list = filteredMenu();
    if (!state.menu) {
      el.innerHTML = '<div class="empty"><div class="big">⋯</div><b>Меню не загружено</b><p>Нажмите «Обновить», чтобы загрузить меню.</p></div>';
      return;
    }
    if (!list.length) {
      el.innerHTML = '<div class="empty"><div class="big"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M4 9h16"/></svg></div><b>Блюд не найдено</b><p>Измените фильтр или поисковый запрос.</p></div>';
      return;
    }
    el.innerHTML = list.map(menuCard).join('');
  }
  function updateUntilPreview() {
    var el = document.getElementById('dish-new-until');
    if (!el) return;
    var on = document.getElementById('dish-new-toggle').checked;
    if (!on) { el.textContent = ''; return; }
    var from = document.getElementById('dish-new-from').value || localToday();
    var daysSel = document.getElementById('dish-new-days').value;
    var days = daysSel === 'custom' ? (Number(document.getElementById('dish-new-custom').value) || 0) : Number(daysSel);
    if (!days || days < 1) { el.textContent = 'Укажите срок отображения'; return; }
    // Локальная календарная арифметика для предпросмотра (совпадает с серверной).
    var d = new Date(from + 'T00:00:00');
    d.setDate(d.getDate() + days);
    var until = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    el.textContent = 'Показывать NEW до ' + fmtShortDate(until) + ' (включительно)';
  }
  /* ---------- menu CRUD (dish edit / category / delete / availability) ---------- */
  function populateDishCategorySelect(selectedId) {
    var sel = document.getElementById('dish-edit-category');
    if (!sel) return;
    var cats = (state.menu && state.menu.categories) ? state.menu.categories : [];
    var html = '';
    cats.forEach(function (c) {
      if (!c || !c.id) return;
      html += '<option value="' + esc(c.id) + '"' + (c.id === selectedId ? ' selected' : '') + '>' + esc(c.title || c.id) + '</option>';
    });
    sel.innerHTML = html;
  }
  function openDishEditModal(dishId) {
    var it = dishId ? findDish(dishId) : null;
    var d = it ? it.dish : null;
    state.editingDishId = dishId || null;
    state.editingDishNew = d ? { new: d.new === true, from: d.new_from || '', days: d.new_days || null } : null;
    document.getElementById('dish-edit-title').textContent = d ? 'Изменить блюдо' : 'Добавить блюдо';
    document.getElementById('dish-edit-name').value = d ? (d.name || '') : '';
    document.getElementById('dish-edit-en').value = d ? (d.en || '') : '';
    document.getElementById('dish-edit-desc').value = d ? (d.desc || '') : '';
    document.getElementById('dish-edit-price').value = d ? (d.price || '') : '';
    document.getElementById('dish-edit-available').checked = d ? d.available !== false : true;
    populateDishCategorySelect(d ? (it.category && it.category.id) : '');

    // Настройки «Новинка» (перенесены из отдельной модалки в «Дополнительно»).
    var on = d ? d.new === true : false;
    document.getElementById('dish-new-toggle').checked = on;
    document.getElementById('dish-new-from').value = d && d.new_from ? d.new_from : localToday();
    var nd = (d && typeof d.new_days === 'number' && d.new_days > 0) ? d.new_days : 14;
    var days = (nd === 7 || nd === 14 || nd === 30) ? String(nd) : 'custom';
    document.getElementById('dish-new-days').value = days;
    document.getElementById('dish-new-custom').value = days === 'custom' ? nd : 14;
    document.getElementById('dish-new-custom-wrap').hidden = days !== 'custom';
    updateUntilPreview();

    // Сворачиваем «Дополнительно» при каждом открытии.
    var extra = document.getElementById('dish-edit-modal').querySelector('details.de-extra');
    if (extra) extra.removeAttribute('open');

    state.dishPhotoData = d ? (d.photo || '') : '';
    state.dishOriginalPhoto = d ? (d.photo || '') : '';
    var prev = document.getElementById('dish-edit-photo');
    var img = document.getElementById('dish-edit-photo-img');
    var file = document.getElementById('dish-edit-photo-input');
    if (file) file.value = '';
    if (state.dishPhotoData) {
      img.src = menuPhotoUrl(state.dishPhotoData);
      prev.hidden = false;
    } else {
      img.removeAttribute('src');
      prev.hidden = true;
    }
    document.getElementById('dish-edit-modal').hidden = false;
    syncBackButton();
  }
  function closeDishEditModal() {
    document.getElementById('dish-edit-modal').hidden = true;
    state.editingDishId = null;
    state.editingDishNew = null;
    state.dishPhotoData = '';
    state.dishOriginalPhoto = '';
    syncBackButton();
  }
  function handleDishPhoto(file) {
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) { toast('Фото больше 3 МБ. Выберите файл поменьше.', 'error'); return; }
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { toast('Допустимы только JPG, PNG или WebP.', 'error'); return; }
    var reader = new FileReader();
    reader.onload = function () {
      state.dishPhotoData = String(reader.result || '');
      var prev = document.getElementById('dish-edit-photo');
      var img = document.getElementById('dish-edit-photo-img');
      if (prev && img) { img.src = state.dishPhotoData; prev.hidden = false; }
    };
    reader.readAsDataURL(file);
  }
  function clearDishPhoto() {
    state.dishPhotoData = '';
    var prev = document.getElementById('dish-edit-photo');
    var img = document.getElementById('dish-edit-photo-img');
    var file = document.getElementById('dish-edit-photo-input');
    if (file) file.value = '';
    if (img) img.removeAttribute('src');
    if (prev) prev.hidden = true;
  }
  function submitDishEditModal() {
    var name = document.getElementById('dish-edit-name').value.trim();
    var en = document.getElementById('dish-edit-en').value.trim();
    var desc = document.getElementById('dish-edit-desc').value.trim();
    var price = document.getElementById('dish-edit-price').value.trim();
    var categoryId = document.getElementById('dish-edit-category').value;
    var available = document.getElementById('dish-edit-available').checked;

    if (!name) { toast('Укажите название', 'error'); return; }
    var priceNum = parseFloat(price.replace(',', '.'));
    if (!price || isNaN(priceNum) || priceNum <= 0) { toast('Укажите цену числом (например: 70 смн)', 'error'); return; }
    if (!categoryId) { toast('Выберите категорию', 'error'); return; }

    var saveBtn = document.getElementById('dish-edit-save');
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Сохранение…'; }

    var action = state.editingDishId ? 'updateDish' : 'addDish';

    // Настройки «Новинка» применяем только к существующему блюду (новое создаётся без NEW).
    var newPatch = null;
    if (action === 'updateDish') {
      var newOn = document.getElementById('dish-new-toggle').checked;
      var newFrom = document.getElementById('dish-new-from').value;
      var newDaysSel = document.getElementById('dish-new-days').value;
      var newDays = newDaysSel === 'custom' ? Number(document.getElementById('dish-new-custom').value) : Number(newDaysSel);
      if (newOn && !newFrom) { toast('Укажите дату начала публикации', 'error'); return; }
      if (newOn && (!newDays || newDays < 1 || newDays > 365)) { toast('Укажите срок от 1 до 365 дней', 'error'); return; }
      newPatch = { new: newOn };
      if (newOn) { newPatch.new_from = newFrom; newPatch.new_days = newDays; }
    }

    var payload = {
      name: name,
      en: en,
      desc: desc,
      price: price,
      category_id: categoryId,
      available: available,
    };
    if (action === 'updateDish') {
      payload.dish_id = state.editingDishId;
      // Фото отправляем только если оно изменилось (иначе сервер сохранил бы путь 'photos/..' как ошибку).
      if (state.dishPhotoData !== state.dishOriginalPhoto) {
        payload.photo = state.dishPhotoData || '';
      }
    } else {
      payload.photo = state.dishPhotoData || '';
    }

    var editedDishId = state.editingDishId;
    manageMenu(action, payload).then(function (res) {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Сохранить'; }
      if (res.ok) {
        var finish = function (newErr) {
          closeDishEditModal();
          // Перезагружаем меню из БД, чтобы показать актуальное состояние в админке.
          loadMenu().then(function (r) {
            if (r.ok && r.payload) {
              state.menu = r.payload;
              renderMenu();
            }
          });
          toast(action === 'addDish' ? 'Блюдо добавлено' : 'Блюдо обновлено', 'ok');
          if (newErr) toast('Новинка не сохранена: ' + newErr, 'error');
        };
        if (newPatch && editedDishId) {
          updateDishNew(editedDishId, newPatch).then(function (nr) {
            var err = (!nr.ok && nr.data && nr.data.error) ? nr.data.error : (nr.ok ? '' : 'Ошибка');
            finish(err || null);
          });
        } else {
          finish(null);
        }
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось сохранить: ' + err, 'error');
      }
    });
  }
  function openCategoryModal() {
    document.getElementById('category-modal-title').textContent = 'Добавить категорию';
    document.getElementById('category-title').value = '';
    document.getElementById('category-modal').hidden = false;
    syncBackButton();
  }
  function closeCategoryModal() {
    document.getElementById('category-modal').hidden = true;
    syncBackButton();
  }
  function submitCategoryModal() {
    var title = document.getElementById('category-title').value.trim();
    if (!title) { toast('Укажите название категории', 'error'); return; }

    var saveBtn = document.getElementById('category-save');
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Сохранение…'; }

    manageMenu('addCategory', { title: title }).then(function (res) {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Сохранить'; }
      if (res.ok) {
        closeCategoryModal();
        loadMenu().then(function (r) {
          if (r.ok && r.payload) {
            state.menu = r.payload;
            renderMenu();
          }
        });
        toast('Категория добавлена', 'ok');
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось сохранить: ' + err, 'error');
      }
    });
  }
  function deleteDishFromMenu(dishId) {
    var saveToast = toast;
    manageMenu('deleteDish', { dish_id: dishId }).then(function (res) {
      if (res.ok) {
        loadMenu().then(function (r) {
          if (r.ok && r.payload) {
            state.menu = r.payload;
            renderMenu();
          }
        });
        toast('Блюдо удалено', 'ok');
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось удалить: ' + err, 'error');
      }
    });
  }
  function toggleDishAvailable(dishId, available) {
    manageMenu('setAvailable', { dish_id: dishId, available: available }).then(function (res) {
      if (res.ok) {
        // Обновляем локальную копию без полной перезагрузки (быстро для toggle).
        var it = findDish(dishId);
        if (it) it.dish.available = available;
        renderMenu();
        toast(available ? 'Блюдо в наличии' : 'Блюдо скрыто из меню', 'ok');
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось изменить наличие: ' + err, 'error');
        // Вернуть переключатель в прежнее состояние.
        loadMenu().then(function (r) { if (r.ok && r.payload) { state.menu = r.payload; renderMenu(); } });
      }
    });
  }

  /* ---------- banners / promos ---------- */
  function bannerActionLabel(b) {
    if (b.action_type === 'dish') return 'Блюдо · ' + (b.action_target || '—');
    if (b.action_type === 'category') return 'Категория · ' + (b.action_target || '—');
    return 'Акция';
  }
  function bannerInWindow(b) {
    var today = localToday();
    if (b.start_date && today < b.start_date) return false;
    if (b.end_date && today > b.end_date) return false;
    return true;
  }
  function renderBannerStats() {
    var el = document.getElementById('banner-stats');
    if (!el) return;
    var s = state.bannerStats;
    el.innerHTML =
      '<div class="stat"><b>' + s.total + '</b><span>Всего баннеров</span></div>' +
      '<div class="stat"><b>' + s.active + '</b><span>Активных</span></div>' +
      '<div class="stat"><b>' + s.impressions + '</b><span>Показов</span></div>' +
      '<div class="stat"><b>' + s.clicks + '</b><span>Нажатий</span></div>' +
      '<div class="stat"><b>' + s.ctr + '%</b><span>CTR</span></div>';
  }
  function bannerCardHtml(b) {
    var ph = b.photo || '';
    var thumb = ph
      ? '<span class="bn-photo" style="background-image:url(\'' + esc(ph) + '\')"></span>'
      : '<span class="bn-photo bn-photo-empty">V</span>';
    var ctr = (Number(b.impressions) > 0) ? Math.round((Number(b.clicks) / Number(b.impressions)) * 1000) / 10 : 0;
    var today = localToday();
    var inWindow = bannerInWindow(b);
    var statusCls = b.active ? (inWindow ? 'ok' : 'new') : 'canceled';
    var statusTxt = b.active ? (inWindow ? 'Показывается' : 'Вне окна дат') : 'Отключён';
    var dates = (b.start_date || b.end_date)
      ? (fmtShortDate(b.start_date) || '…') + ' — ' + (fmtShortDate(b.end_date) || '…')
      : 'Без ограничения дат';
    return '<div class="banner-card" data-banner-id="' + esc(b.id) + '">' +
      thumb +
      '<div class="bn-body">' +
        '<div class="bn-title">' + esc(b.title || 'Без заголовка') + '</div>' +
        (b.description ? '<div class="bn-desc">' + esc(b.description) + '</div>' : '') +
        '<div class="bn-meta">' +
          '<span class="status-pill ' + statusCls + '">' + statusTxt + '</span>' +
          '<span class="muted">' + esc(bannerActionLabel(b)) + '</span>' +
        '</div>' +
        '<div class="bn-meta">' +
          '<span class="muted">' + dates + '</span>' +
          '<span class="muted">Показы ' + (b.impressions || 0) + ' · Клики ' + (b.clicks || 0) + ' · CTR ' + ctr + '%</span>' +
        '</div>' +
      '</div>' +
      '<div class="bn-actions">' +
        '<label class="bn-toggle" title="Включить / отключить"><input type="checkbox" data-banner-toggle="' + esc(b.id) + '"' + (b.active ? ' checked' : '') + '></label>' +
        '<button class="bn-btn" type="button" data-banner-edit="' + esc(b.id) + '">Изменить</button>' +
        '<button class="bn-btn danger" type="button" data-banner-del="' + esc(b.id) + '">Удалить</button>' +
      '</div>' +
    '</div>';
  }
  function renderBanners() {
    var el = document.getElementById('banners-list');
    if (!el) return;
    var cnt = document.getElementById('banners-count');
    if (cnt) cnt.textContent = state.banners.length;
    renderBannerStats();
    if (!state.banners.length) {
      el.innerHTML = '<div class="empty"><div class="big"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg></div><b>Баннеров пока нет</b><p>Нажмите «Добавить баннер», чтобы создать первую акцию.</p></div>';
      return;
    }
    var list = state.banners.slice().sort(function (a, b) {
      return (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);
    });
    el.innerHTML = list.map(bannerCardHtml).join('');
  }

  // Наполняем выпадающий список цели действия: блюда или категории.
  function populateBannerTarget(type, target) {
    var sel = document.getElementById('banner-target');
    if (!sel) return;
    var html = '';
    if (type === 'dish') {
      flatMenu().forEach(function (it) {
        html += '<option value="' + esc(it.dish.id) + '"' + (it.dish.id === target ? ' selected' : '') + '>Блюдо · ' + esc(it.dish.name) + ' (' + esc(it.category.title || '') + ')</option>';
      });
    } else if (type === 'category') {
      (state.menu && state.menu.categories || []).forEach(function (c) {
        html += '<option value="' + esc(c.id) + '"' + (c.id === target ? ' selected' : '') + '>Категория · ' + esc(c.title) + '</option>';
      });
    }
    sel.innerHTML = html;
  }
  function updateBannerTargetVisibility() {
    var type = document.getElementById('banner-action').value;
    document.getElementById('banner-target-wrap').hidden = type === 'promo';
    if (type !== 'promo') populateBannerTarget(type, document.getElementById('banner-target').value);
  }

  function openBannerModal(bannerId) {
    var b = null;
    state.banners.forEach(function (x) { if (x.id === bannerId) b = x; });
    state.editingBannerId = bannerId || null;
    document.getElementById('banner-modal-title').textContent = b ? 'Изменить баннер' : 'Добавить баннер';
    document.getElementById('banner-title').value = b ? (b.title || '') : '';
    document.getElementById('banner-desc').value = b ? (b.description || '') : '';
    document.getElementById('banner-btn-text').value = b ? (b.button_text || 'Подробнее') : 'Подробнее';
    document.getElementById('banner-action').value = b ? (b.action_type || 'promo') : 'promo';
    document.getElementById('banner-start').value = b ? (b.start_date || '') : '';
    document.getElementById('banner-end').value = b ? (b.end_date || '') : '';
    document.getElementById('banner-sort').value = b ? (Number(b.sort_order) || 0) : 0;
    document.getElementById('banner-active').checked = b ? b.active === true : true;
    populateBannerTarget(b ? (b.action_type || 'promo') : 'promo', b ? (b.action_target || '') : '');
    updateBannerTargetVisibility();

    // Фото: при редактировании показываем текущее; при создании — пусто.
    state.bannerPhoto = b ? (b.photo || '') : '';
    var prev = document.getElementById('banner-photo-preview');
    var img = document.getElementById('banner-photo-img');
    var hint = document.getElementById('banner-photo-hint');
    var file = document.getElementById('banner-photo');
    if (file) file.value = '';
    if (state.bannerPhoto) {
      img.src = state.bannerPhoto;
      prev.hidden = false;
      hint.textContent = 'Нажмите, чтобы заменить фото';
    } else {
      img.removeAttribute('src');
      prev.hidden = true;
      hint.textContent = 'Загрузить фото (JPG / PNG / WebP, до 5 МБ)';
    }
    document.getElementById('banner-modal').hidden = false;
    syncBackButton();
  }
  function closeBannerModal() {
    document.getElementById('banner-modal').hidden = true;
    state.editingBannerId = null;
    state.bannerPhoto = '';
    syncBackButton();
  }
  function handleBannerPhoto(file) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast('Фото больше 5 МБ. Выберите файл поменьше.', 'error');
      return;
    }
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      toast('Допустимы только JPG, PNG или WebP.', 'error');
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      state.bannerPhoto = String(reader.result || '');
      var prev = document.getElementById('banner-photo-preview');
      var img = document.getElementById('banner-photo-img');
      var hint = document.getElementById('banner-photo-hint');
      if (prev && img) { img.src = state.bannerPhoto; prev.hidden = false; }
      if (hint) hint.textContent = 'Фото выбрано — нажмите, чтобы заменить';
    };
    reader.readAsDataURL(file);
  }
  function clearBannerPhoto() {
    state.bannerPhoto = '';
    var prev = document.getElementById('banner-photo-preview');
    var img = document.getElementById('banner-photo-img');
    var hint = document.getElementById('banner-photo-hint');
    var file = document.getElementById('banner-photo');
    if (file) file.value = '';
    if (img) img.removeAttribute('src');
    if (prev) prev.hidden = true;
    if (hint) hint.textContent = 'Загрузить фото (JPG / PNG / WebP, до 5 МБ)';
  }
  function submitBannerModal() {
    var title = document.getElementById('banner-title').value.trim();
    var desc = document.getElementById('banner-desc').value.trim();
    var btnText = document.getElementById('banner-btn-text').value.trim();
    var actionType = document.getElementById('banner-action').value;
    var target = document.getElementById('banner-target').value;
    var start = document.getElementById('banner-start').value;
    var end = document.getElementById('banner-end').value;
    var sort = Number(document.getElementById('banner-sort').value) || 0;
    var active = document.getElementById('banner-active').checked;

    if (!title) { toast('Укажите заголовок', 'error'); return; }
    if ((actionType === 'dish' || actionType === 'category') && !target) {
      toast(actionType === 'dish' ? 'Выберите блюдо' : 'Выберите категорию', 'error');
      return;
    }
    if (start && end && end < start) { toast('Дата окончания раньше даты начала', 'error'); return; }
    if (!state.bannerPhoto) { toast('Загрузите фотографию баннера', 'error'); return; }

    var payload = {
      id: state.editingBannerId,
      title: title,
      description: desc,
      photo: state.bannerPhoto,
      button_text: btnText || 'Подробнее',
      action_type: actionType,
      action_target: actionType === 'promo' ? '' : target,
      active: active,
      start_date: start,
      end_date: end,
      sort_order: sort,
    };

    var saveBtn = document.getElementById('banner-save');
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Сохранение…'; }

    saveBanner(payload).then(function (res) {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Сохранить'; }
      if (res.ok) {
        closeBannerModal();
        loadBannersAdmin().then(function (r) {
          if (r.ok && Array.isArray(r.data.banners)) {
            state.banners = r.data.banners;
            state.bannerStats = r.data.stats || state.bannerStats;
            renderBanners();
          }
        });
        toast(state.editingBannerId === null ? 'Баннер создан' : 'Баннер обновлён', 'ok');
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось сохранить: ' + err, 'error');
      }
    });
  }
  function toggleBanner(id, active) {
    var b = null;
    state.banners.forEach(function (x) { if (x.id === id) b = x; });
    if (!b) return;
    var payload = {
      id: b.id,
      title: b.title || '',
      description: b.description || '',
      photo: b.photo || '',
      button_text: b.button_text || 'Подробнее',
      action_type: b.action_type || 'promo',
      action_target: b.action_target || '',
      active: active,
      start_date: b.start_date || '',
      end_date: b.end_date || '',
      sort_order: Number(b.sort_order) || 0,
    };
    saveBanner(payload).then(function (res) {
      if (res.ok) {
        b.active = active;
        renderBanners();
        toast(active ? 'Баннер включён' : 'Баннер отключён', 'ok');
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось сохранить: ' + err, 'error');
        renderBanners();
      }
    });
  }
  function deleteBannerConfirm(btn, id) {
    armDelete(btn, function () { doDeleteBanner(id); });
  }
  function doDeleteBanner(id) {
    deleteBanner(id).then(function (res) {
      if (res.ok) {
        state.banners = state.banners.filter(function (x) { return x.id !== id; });
        renderBanners();
        toast('Баннер удалён', 'ok');
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось удалить: ' + err, 'error');
      }
    });
  }

  /* ---------- campaigns / auto messaging ---------- */
  function segmentLabel(seg) {
    return {
      all: 'Все клиенты',
      one: '1 заказ',
      regular: '2–4 заказа',
      vip: 'VIP (5+)',
    }[seg] || 'Все клиенты';
  }
  function renderCampaignStats() {
    var el = document.getElementById('campaign-stats');
    if (!el) return;
    var s = state.campaignStats;
    el.innerHTML =
      '<div class="stat"><b>' + s.total + '</b><span>Всего кампаний</span></div>' +
      '<div class="stat"><b>' + s.active + '</b><span>Активных</span></div>' +
      '<div class="stat"><b>' + s.sent + '</b><span>Отправлено</span></div>' +
      '<div class="stat"><b>' + s.failed + '</b><span>Ошибок доставки</span></div>' +
      '<div class="stat"><b>' + s.returned + '</b><span>Вернулись</span></div>';
  }
  function campaignCardHtml(c) {
    var statusCls = c.active ? 'ok' : 'canceled';
    var statusTxt = c.active ? 'Включена' : 'Отключена';
    var msg = c.message || '';
    var preview = msg.length > 160 ? msg.slice(0, 160) + '…' : msg;
    return '<div class="campaign-card' + (c.active ? '' : ' off') + '" data-campaign-id="' + esc(c.id) + '">' +
      '<div class="cp-body">' +
        '<div class="cp-title">' + esc(c.name || 'Без названия') +
          '<span class="status-pill ' + statusCls + '">' + statusTxt + '</span>' +
        '</div>' +
        '<div class="cp-meta">' +
          '<span class="muted">' + (c.days_inactive || 0) + ' дн. отсутствия</span>' +
          '<span class="muted">' + esc(segmentLabel(c.segment)) + '</span>' +
          '<span class="muted">каждые ' + (c.frequency_hours || 0) + ' ч</span>' +
        '</div>' +
        '<div class="cp-desc">' + esc(preview) + '</div>' +
        '<div class="cp-meta">' +
          '<span class="muted">' + (c.sent || 0) + ' отправлено</span>' +
          '<span class="muted">' + (c.failed || 0) + ' ошибок</span>' +
          '<span class="muted">' + (c.returned || 0) + ' вернулись</span>' +
        '</div>' +
      '</div>' +
      '<div class="cp-actions">' +
        '<label class="bn-toggle" title="Включить / отключить"><input type="checkbox" data-campaign-toggle="' + esc(c.id) + '"' + (c.active ? ' checked' : '') + '></label>' +
        '<button class="bn-btn" type="button" data-campaign-edit="' + esc(c.id) + '">Изменить</button>' +
        '<button class="bn-btn" type="button" data-campaign-test="' + esc(c.id) + '" title="Отправить себе тестовое сообщение">Тест себе</button>' +
        '<button class="bn-btn danger" type="button" data-campaign-del="' + esc(c.id) + '">Удалить</button>' +
      '</div>' +
    '</div>';
  }
  function renderCampaigns() {
    var el = document.getElementById('campaigns-list');
    if (!el) return;
    var cnt = document.getElementById('campaigns-count');
    if (cnt) cnt.textContent = state.campaigns.length;
    renderCampaignStats();
    renderCampaignHistory();
    if (!state.campaigns.length) {
      el.innerHTML = '<div class="empty"><div class="big"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></div><b>Кампаний пока нет</b><p>Нажмите «+ Кампания», чтобы создать первый сценарий возвращения клиента.</p></div>';
      return;
    }
    var list = state.campaigns.slice().sort(function (a, b) {
      var da = Number(a.days_inactive) || 0;
      var db = Number(b.days_inactive) || 0;
      if (da !== db) return da - db;
      return (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);
    });
    el.innerHTML = list.map(campaignCardHtml).join('');
  }
  function renderCampaignHistory() {
    var el = document.getElementById('campaign-history-list');
    if (!el) return;
    if (!state.campaignHistory.length) {
      el.innerHTML = '<div class="empty small"><p>Отправок ещё не было. Запустите цепочку (или Dry run), чтобы увидеть историю.</p></div>';
      return;
    }
    el.innerHTML = state.campaignHistory.map(function (m) {
      var cls = m.status === 'sent' ? 'done' : 'canceled';
      var txt = m.status === 'sent' ? 'Отправлено' : 'Ошибка';
      return '<div class="hist-row">' +
        '<span class="status-pill ' + cls + '">' + txt + '</span>' +
        '<span class="hist-main"><b>' + esc(m.campaign_name || '—') + '</b>' +
        (m.customer_name ? ' · ' + esc(m.customer_name) : '') + '</span>' +
        '<span class="muted">' + fmtTime(m.sent_at) + '</span>' +
        (m.error ? '<span class="hist-err" title="' + esc(m.error) + '">' + esc(String(m.error).slice(0, 60)) + '</span>' : '') +
      '</div>';
    }).join('');
  }

  function openCampaignModal(campaignId) {
    var c = null;
    state.campaigns.forEach(function (x) { if (x.id === campaignId) c = x; });
    state.editingCampaignId = campaignId || null;
    document.getElementById('campaign-modal-title').textContent = c ? 'Изменить кампанию' : 'Добавить кампанию';
    document.getElementById('campaign-name').value = c ? (c.name || '') : '';
    document.getElementById('campaign-days').value = c ? (Number(c.days_inactive) || 0) : 3;
    document.getElementById('campaign-message').value = c ? (c.message || '') : '';
    document.getElementById('campaign-segment').value = c ? (c.segment || 'all') : 'all';
    document.getElementById('campaign-freq').value = c ? (Number(c.frequency_hours) || 24) : 24;
    document.getElementById('campaign-active').checked = c ? c.active === true : true;
    document.getElementById('campaign-modal').hidden = false;
    syncBackButton();
  }
  function closeCampaignModal() {
    document.getElementById('campaign-modal').hidden = true;
    state.editingCampaignId = null;
    syncBackButton();
  }
  function submitCampaignModal() {
    var name = document.getElementById('campaign-name').value.trim();
    var message = document.getElementById('campaign-message').value.trim();
    var days = Math.floor(Number(document.getElementById('campaign-days').value));
    var freq = Math.floor(Number(document.getElementById('campaign-freq').value));
    var segment = document.getElementById('campaign-segment').value;
    var active = document.getElementById('campaign-active').checked;

    if (!name) { toast('Укажите название кампании', 'error'); return; }
    if (!message) { toast('Укажите текст сообщения', 'error'); return; }
    if (!Number.isFinite(days) || days < 0) { toast('Некорректный срок отсутствия', 'error'); return; }
    if (!Number.isFinite(freq) || freq < 0) { toast('Некорректная частота контактов', 'error'); return; }

    var payload = {
      id: state.editingCampaignId,
      name: name,
      message: message,
      days_inactive: days,
      frequency_hours: freq,
      segment: segment,
      active: active,
      sort_order: days, // порядок цепочки совпадает со сроком (3 → 7 → 30)
    };

    var saveBtn = document.getElementById('campaign-save');
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Сохранение…'; }

    saveCampaign(payload).then(function (res) {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Сохранить'; }
      if (res.ok) {
        closeCampaignModal();
        loadCampaignsAdmin().then(function (r) {
          if (r.ok && Array.isArray(r.data.campaigns)) {
            state.campaigns = r.data.campaigns;
            state.campaignStats = r.data.stats || state.campaignStats;
            state.campaignHistory = r.data.history || [];
            renderCampaigns();
          }
        });
        toast(state.editingCampaignId === null ? 'Кампания создана' : 'Кампания обновлена', 'ok');
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось сохранить: ' + err, 'error');
      }
    });
  }
  function toggleCampaign(id, active) {
    var c = null;
    state.campaigns.forEach(function (x) { if (x.id === id) c = x; });
    if (!c) return;
    saveCampaign({
      id: c.id,
      name: c.name || '',
      message: c.message || '',
      days_inactive: Number(c.days_inactive) || 0,
      frequency_hours: Number(c.frequency_hours) || 24,
      segment: c.segment || 'all',
      active: active,
      sort_order: Number(c.sort_order) || 0,
    }).then(function (res) {
      if (res.ok) {
        c.active = active;
        renderCampaigns();
        toast(active ? 'Кампания включена' : 'Кампания отключена', 'ok');
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось сохранить: ' + err, 'error');
        renderCampaigns();
      }
    });
  }
  function deleteCampaignConfirm(btn, id) {
    armDelete(btn, function () { doDeleteCampaign(id); });
  }
  function doDeleteCampaign(id) {
    deleteCampaign(id).then(function (res) {
      if (res.ok) {
        state.campaigns = state.campaigns.filter(function (x) { return x.id !== id; });
        renderCampaigns();
        toast('Кампания удалена', 'ok');
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось удалить: ' + err, 'error');
      }
    });
  }

  function showCampaignRunResult(res) {
    var title = document.getElementById('campaign-run-title');
    var box = document.getElementById('campaign-run-result');
    if (!box) return;
    var d = res && res.data ? res.data : {};
    var mode = d.mode || 'live';
    var modeLabel = mode === 'dry_run' ? 'Dry run (предпросмотр, без отправки)' : (mode === 'test' ? 'Тест-рассылка (только тестовые аккаунты)' : 'Живой запуск');
    if (title) title.textContent = 'Результат: ' + modeLabel;

    var html = '';
    if (res.ok) {
      html += '<div class="run-summary">' +
        '<div class="stat"><b>' + (d.sent || 0) + '</b><span>Отправлено</span></div>' +
        '<div class="stat"><b>' + (d.failed || 0) + '</b><span>Ошибок</span></div>' +
        '<div class="stat"><b>' + (d.skipped || 0) + '</b><span>Пропущено</span></div>' +
        '</div>';
      if (d.message) html += '<p class="run-note">' + esc(d.message) + '</p>';
      if (Array.isArray(d.planned) && d.planned.length) {
        html += '<p class="run-sub">План рассылки (' + d.planned.length + '):</p>';
        html += '<div class="run-list">' + d.planned.map(function (p) {
          return '<div class="run-row"><span class="status-pill new">' + esc(p.campaign_name || '—') + '</span>' +
            '<span class="hist-main">' + esc(p.customer_name || '—') + ' · ' + (p.inactivity_days || 0) + ' дн.</span></div>';
        }).join('') + '</div>';
      }
      if (Array.isArray(d.planned) && !d.planned.length) {
        html += '<p class="run-note">Нет подходящих получателей: никто не удовлетворяет условиям рассылки (срок, согласие, сегмент, частота).</p>';
      }
      if (Array.isArray(d.run && d.run.failures) && d.run.failures.length) {
        html += '<p class="run-sub">Ошибки доставки:</p>';
        html += '<div class="run-list">' + d.run.failures.map(function (f) {
          return '<div class="run-row"><span class="status-pill canceled">ошибка</span>' +
            '<span class="hist-main">' + esc(f.customer_name || ('id ' + f.telegram_id)) + '</span>' +
            '<span class="hist-err">' + esc(String(f.error || '').slice(0, 80)) + '</span></div>';
        }).join('') + '</div>';
      }
    } else {
      var err = d.error || 'Ошибка';
      html += '<p class="run-note error">' + esc(err) + '</p>';
    }
    box.innerHTML = html;
    document.getElementById('campaign-run-modal').hidden = false;
    syncBackButton();
  }
  function closeCampaignRunModal() {
    document.getElementById('campaign-run-modal').hidden = true;
    syncBackButton();
  }

  function runCampaignsFromAdmin(mode, btn) {
    if (state.campaignRunBusy) return;
    var labels = { live: 'Запустить живую цепочку', test: 'Тест-рассылку', dry_run: 'Dry run' };
    var act = labels[mode] || 'Запуск';
    // Живая цепочка рассылает сообщения клиентам — двухшаговое подтверждение
    // вместо window.confirm (не работает в Telegram WebView).
    if (mode === 'live') {
      armDelete(btn, function () { doRunCampaigns(mode, act); }, 'Точно запустить?');
      return;
    }
    doRunCampaigns(mode, act);
  }

  function doRunCampaigns(mode, act) {
    if (state.campaignRunBusy) return;
    state.campaignRunBusy = true;
    toast(act + '…', null);
    runCampaigns(mode).then(function (res) {
      state.campaignRunBusy = false;
      if (res.ok) {
        showCampaignRunResult(res);
        loadCampaignsAdmin().then(function (r) {
          if (r.ok && Array.isArray(r.data.campaigns)) {
            state.campaigns = r.data.campaigns;
            state.campaignStats = r.data.stats || state.campaignStats;
            state.campaignHistory = r.data.history || [];
            renderCampaigns();
          }
        });
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast((res.http === 401 || res.http === 403) ? 'Доступ запрещён' : 'Не удалось запустить: ' + err, 'error');
      }
    });
  }
  function testCampaignToSelf(campaignId) {
    toast('Отправляю тестовое сообщение…', null);
    campaignTest(campaignId).then(function (res) {
      if (res.ok) {
        toast('Тестовое сообщение отправлено вам в Telegram', 'ok');
      } else {
        var err = res.data && res.data.error ? res.data.error : 'Ошибка';
        toast('Не удалось отправить: ' + err, 'error');
      }
    });
  }

  /* ---------- analytics ---------- */
  var ANA_C = {
    gold: '#B08A57',
    green: '#153B30',
    ok: '#2F6B4F',
    danger: '#A8423A',
    blue: '#5B7C99',
    muted: '#B3AA99',
  };
  function fmtMoney(n) { return fmtPrice(n); }
  function fmtAnaDay(key) { var p = String(key).split('-'); return p.length === 3 ? (p[2] + '.' + p[1]) : String(key); }
  var ANA_MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  function fmtAnaMonth(key) {
    var p = String(key).split('-');
    if (p.length < 2) return String(key);
    var mi = Number(p[1]) - 1;
    return (ANA_MONTHS[mi] || p[1]) + ' ' + p[0];
  }
  function fmtAxis(v) {
    if (v >= 1000000) return (v / 1000000).toFixed(1).replace('.0', '') + 'М';
    if (v >= 1000) return (v / 1000).toFixed(1).replace('.0', '') + 'т';
    return String(Math.round(v * 10) / 10);
  }
  function shortLabel(s, n) {
    s = String(s == null ? '' : s);
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }
  function anaChartBar(categories) {
    if (!categories || !categories.length) return '<div class="ana-empty">Нет данных</div>';
    var maxV = 0;
    categories.forEach(function (c) {
      (c.series || []).forEach(function (s) { if ((s.value || 0) > maxV) maxV = s.value || 0; });
    });
    if (maxV <= 0) return '<div class="ana-empty">Нет данных за выбранный период</div>';

    var W = 680, H = 210, padL = 38, padR = 8, padT = 12, padB = 26;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var n = categories.length;
    var groupW = plotW / n;
    var perSeries = Math.max(1, (categories[0].series || []).length);
    var barW = Math.min(30, Math.max(5, (groupW - 10) / perSeries - 4));

    var grid = '';
    for (var g = 0; g <= 4; g++) {
      var gy = padT + plotH - (plotH * g / 4);
      var gv = maxV * g / 4;
      grid += '<line x1="' + padL + '" y1="' + gy + '" x2="' + (W - padR) + '" y2="' + gy + '" class="ana-grid"/>';
      grid += '<text x="' + (padL - 6) + '" y="' + (gy + 3) + '" class="ana-axis">' + fmtAxis(gv) + '</text>';
    }

    var bars = '';
    categories.forEach(function (c, i) {
      var cx = padL + groupW * i + groupW / 2;
      var sers = c.series || [];
      var totalW = sers.length * barW + (sers.length - 1) * 3;
      var startX = cx - totalW / 2;
      sers.forEach(function (s, j) {
        var v = s.value || 0;
        var h = maxV > 0 ? (v / maxV) * plotH : 0;
        var x = startX + j * (barW + 3);
        var y = padT + plotH - h;
        bars += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(0, h).toFixed(1) + '" rx="2" fill="' + s.color + '"><title>' + esc((s.name || '') + ': ' + v) + '</title></rect>';
        if (h > 15) bars += '<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (y + 12).toFixed(1) + '" class="ana-barval">' + v + '</text>';
      });
      bars += '<text x="' + cx.toFixed(1) + '" y="' + (H - 6) + '" class="ana-axis ana-xlabel">' + esc(shortLabel(c.label, 12)) + '</text>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="ana-svg">' + grid + bars + '</svg>';
  }

  function anaChartLine(points, color) {
    if (!points || !points.length) return '<div class="ana-empty">Нет данных</div>';
    var maxV = 0;
    points.forEach(function (p) { if ((p.value || 0) > maxV) maxV = p.value || 0; });
    if (maxV <= 0) return '<div class="ana-empty">Нет данных</div>';

    var W = 680, H = 210, padL = 38, padR = 10, padT = 12, padB = 26;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var stepX = points.length > 1 ? plotW / (points.length - 1) : 0;

    var pts = points.map(function (p, i) {
      var x = padL + stepX * i;
      var y = padT + plotH - ((p.value || 0) / maxV) * plotH;
      return { x: x, y: y, label: p.label, value: p.value || 0 };
    });

    var grid = '';
    for (var g = 0; g <= 4; g++) {
      var gy = padT + plotH - (plotH * g / 4);
      var gv = maxV * g / 4;
      grid += '<line x1="' + padL + '" y1="' + gy + '" x2="' + (W - padR) + '" y2="' + gy + '" class="ana-grid"/>';
      grid += '<text x="' + (padL - 6) + '" y="' + (gy + 3) + '" class="ana-axis">' + fmtAxis(gv) + '</text>';
    }

    var poly = pts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
    var area = padL + ',' + (padT + plotH) + ' ' + poly + ' ' + (pts[pts.length - 1].x.toFixed(1)) + ',' + (padT + plotH);
    var dots = pts.map(function (p) {
      return '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="3" fill="' + color + '"><title>' + esc(p.label + ': ' + p.value) + '</title></circle>';
    }).join('');
    var step = Math.max(1, Math.ceil(points.length / 8));
    var xlabels = '';
    pts.forEach(function (p, i) {
      if (i % step === 0) xlabels += '<text x="' + p.x.toFixed(1) + '" y="' + (H - 6) + '" class="ana-axis ana-xlabel">' + esc(shortLabel(p.label, 8)) + '</text>';
    });

    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="ana-svg">' + grid +
      '<polygon points="' + area + '" class="ana-area"/><polyline points="' + poly + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>' +
      dots + xlabels + '</svg>';
  }

  function anaKpi(label, value, sub) {
    return '<div class="ana-kpi">' +
      '<div class="ana-kpi-body">' +
        '<div class="ana-kpi-label">' + esc(label) + '</div>' +
        '<div class="ana-kpi-value">' + esc(String(value)) + '</div>' +
        (sub ? '<div class="ana-kpi-sub">' + esc(sub) + '</div>' : '') +
      '</div></div>';
  }

  function anaChartBox(title, inner, legend) {
    return '<div class="ana-chart">' +
      '<div class="ana-chart-head"><h4>' + esc(title) + '</h4>' + (legend ? '<div class="ana-legend">' + legend + '</div>' : '') + '</div>' +
      '<div class="ana-chart-body">' + inner + '</div></div>';
  }
  function anaLegend(items) {
    return items.map(function (it) {
      return '<span class="ana-legend-item"><i style="background:' + it.color + '"></i>' + esc(it.name) + '</span>';
    }).join('');
  }

  function renderAnalytics() {
    var el = document.getElementById('ana-kpis');
    var ch = document.getElementById('ana-charts');
    if (!el) return;
    var d = state.analytics;
    if (!d || !d.ok) {
      el.innerHTML = '<div class="empty small">Нет данных. Нажмите «Показать», чтобы рассчитать показатели.</div>';
      ch.innerHTML = '';
      return;
    }
    var m = d.metrics, s = d.series;
    var rangeNote = (state.anaFrom || state.anaTo)
      ? 'период ' + (state.anaFrom || '…') + ' — ' + (state.anaTo || '…')
      : 'за всё время';

    el.innerHTML =
      anaKpi('Всего клиентов', m.totalCustomers, 'зарегистрировано в базе') +
      anaKpi('Новые клиенты', m.newCustomers.inRange, 'сегодня ' + m.newCustomers.day + ' · 7 дней ' + m.newCustomers.week + ' · 30 дней ' + m.newCustomers.month) +
      anaKpi('Повторные клиенты', m.repeatCustomers, 'сделали 2 и более завершённых заказа') +
      anaKpi('Неактивные клиенты', m.inactiveCustomers, 'нет завершённого заказа 30+ дней') +
      anaKpi('Выручка', fmtMoney(m.revenue), rangeNote) +
      anaKpi('Завершённые заказы', m.ordersDone, 'в работе ' + m.ordersInProgress + ' · отменено ' + m.ordersCanceled) +
      anaKpi('Покупатели', m.uniqueBuyers, 'уникальных клиентов за период') +
      anaKpi('Повторные покупки', m.repeatOrders, 'выручка от них ' + fmtMoney(m.repeatRevenue)) +
      anaKpi('Средний чек', fmtMoney(m.avgOrderValue), 'в среднем ' + m.avgOrdersPerCustomer + ' заказа на покупателя') +
      anaKpi('Отзывы', m.reviews.count, m.reviews.count ? ('средняя оценка ' + m.reviews.avg + ' из 5') : 'пока нет отзывов') +
      anaKpi('Вернулись после рассылки', m.returnedAfterCampaign, 'сделали заказ после сообщения') +
      anaKpi('Переходы по баннерам', m.banners.clicks, 'показов ' + m.banners.impressions + ' · CTR ' + m.banners.ctr + '%');

    var html = '';
    html += anaChartBox('Рост клиентской базы', anaChartLine(
      (s.customerGrowth || []).map(function (p) { return { label: fmtAnaDay(p.date), value: p.total }; }),
      ANA_C.gold
    ));
    html += anaChartBox('Повторные покупки', anaChartBar(
      (s.repeatOrders || []).map(function (p) {
        return { label: fmtAnaMonth(p.period), series: [
          { name: 'Первый заказ', value: p.first, color: ANA_C.muted },
          { name: 'Повторный', value: p.repeat, color: ANA_C.green },
        ] };
      }),
      anaLegend([{ name: 'Первый', color: ANA_C.muted }, { name: 'Повторный', color: ANA_C.green }])
    ));
    html += anaChartBox('Возвращение клиентов', anaChartBar(
      (s.returns || []).map(function (p) {
        return { label: fmtAnaMonth(p.period), series: [{ name: 'Вернулись', value: p.returned, color: ANA_C.ok }] };
      }),
      anaLegend([{ name: 'Вернулись', color: ANA_C.ok }])
    ));
    html += anaChartBox('Эффективность рассылок', anaChartBar(
      (s.campaignEffectiveness || []).map(function (p) {
        return { label: p.name, series: [
          { name: 'Отправлено', value: p.sent, color: ANA_C.blue },
          { name: 'Вернулись', value: p.returned, color: ANA_C.ok },
          { name: 'Ошибки', value: p.failed, color: ANA_C.danger },
        ] };
      }),
      anaLegend([{ name: 'Отправлено', color: ANA_C.blue }, { name: 'Вернулись', color: ANA_C.ok }, { name: 'Ошибки', color: ANA_C.danger }])
    ));
    html += anaChartBox('Переходы по баннерам', anaChartBar(
      (s.bannerClicks || []).map(function (p) {
        return { label: p.title, series: [
          { name: 'Показы', value: p.impressions, color: ANA_C.muted },
          { name: 'Переходы', value: p.clicks, color: ANA_C.gold },
        ] };
      }),
      anaLegend([{ name: 'Показы', color: ANA_C.muted }, { name: 'Переходы', color: ANA_C.gold }])
    ));
    ch.innerHTML = html;
  }

  function renderDiscount() {
    var el = document.getElementById('discount-card');
    if (!el) return;
    var d = state.discount || { enabled: false, percent: 0 };
    var enabled = d.enabled === true;
    var percent = Number.isFinite(Number(d.percent)) ? Number(d.percent) : 0;
    el.innerHTML =
      '<div class="discount-row">' +
        '<div class="discount-info">' +
          '<div class="discount-title">Автоматическая скидка на все заказы</div>' +
          '<div class="discount-hint">' + (enabled
            ? 'Включена: ' + percent + '% — применяется ко всем новым заказам автоматически'
            : 'Выключена — скидка не применяется') + '</div>' +
        '</div>' +
        '<label class="switch">' +
          '<input type="checkbox" id="discount-toggle"' + (enabled ? ' checked' : '') + '>' +
          '<span class="slider"></span>' +
        '</label>' +
      '</div>' +
      '<div class="discount-row discount-percent">' +
        '<label class="discount-label" for="discount-percent">Размер скидки</label>' +
        '<div class="discount-input-row">' +
          '<input type="number" id="discount-percent" min="0" max="100" step="1" value="' + percent + '" inputmode="numeric">' +
          '<span class="discount-unit">%</span>' +
          '<button class="btn-gold" type="button" id="discount-save">Сохранить</button>' +
        '</div>' +
      '</div>' +
      '<div class="discount-note">Скидка считается от подсуммы блюд и не затрагивает стоимость доставки.</div>';
  }

  function handleGlobalDiscountSave(opts) {
    var toggle = document.getElementById('discount-toggle');
    var inp = document.getElementById('discount-percent');
    var enabled = (opts && typeof opts.enabled === 'boolean') ? opts.enabled : (toggle ? toggle.checked : false);
    var val = Number(inp && inp.value);
    if (!isFinite(val)) val = 0;
    val = Math.max(0, Math.min(100, Math.round(val)));

    var btn = document.getElementById('discount-save');
    var tgl = document.getElementById('discount-toggle');
    if (btn) btn.disabled = true;
    if (tgl) tgl.disabled = true;

    saveDiscount({ enabled: enabled, percent: val }).then(function (res) {
      if (res.ok) {
        var d = (res.data && res.data.discount) ? res.data.discount : { enabled: enabled, percent: val };
        state.discount = d;
        renderDiscount();
        toast(enabled ? ('Скидка ' + d.percent + '% включена для всех заказов') : 'Скидка выключена', 'ok');
      } else {
        toast('Не удалось сохранить', 'error');
        renderDiscount();
      }
    }).catch(function () {
      toast('Не удалось сохранить', 'error');
      renderDiscount();
    });
  }

  function formatDscDate(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    function p(n) { return String(n).padStart(2, '0'); }
    return p(d.getDate()) + '.' + p(d.getMonth() + 1) + '.' + d.getFullYear() + ' в ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function dscPublished() {
    var sc = state.dessertShowcase;
    if (!sc) return [];
    var out = [];
    if (Array.isArray(sc.photo_urls)) {
      for (var i = 0; i < sc.photo_urls.length && out.length < 4; i++) {
        if (typeof sc.photo_urls[i] === 'string' && sc.photo_urls[i].trim()) out.push(sc.photo_urls[i].trim());
      }
    }
    if (!out.length && typeof sc.photo_url === 'string' && sc.photo_url.trim()) out.push(sc.photo_url.trim());
    return out;
  }

  function renderDessertShowcase() {
    var el = document.getElementById('dsc-card');
    if (!el) return;
    var published = dscPublished();
    var pending = state.dscPhotos || [];
    var updated = state.dessertShowcase && state.dessertShowcase.updated_at
      ? formatDscDate(state.dessertShowcase.updated_at)
      : '';
    var canAdd = published.length + pending.length < 4;

    var slots = '';
    for (var i = 0; i < 4; i++) {
      var pend = pending[i];
      var pub = published[i];
      if (pend) {
        slots += '<div class="dsc-slot">' +
          '<div class="dsc-slot-img"><img src="' + esc(pend) + '" alt="Новое фото ' + (i + 1) + '"></div>' +
          '<button class="dsc-slot-x" type="button" data-dsc-remove-pending="' + i + '" aria-label="Убрать">✕</button>' +
          '<div class="dsc-slot-tag">Новое</div>' +
        '</div>';
      } else if (pub) {
        slots += '<div class="dsc-slot">' +
          '<div class="dsc-slot-img"><img src="' + esc(pub) + '" alt="Фото ' + (i + 1) + '"></div>' +
          '<button class="dsc-slot-x" type="button" data-dsc-remove-published="' + i + '" aria-label="Удалить фото">✕</button>' +
        '</div>';
      } else {
        slots += '<div class="dsc-slot dsc-slot-empty" data-dsc-add-slot>' +
          '<span class="dsc-slot-plus">+</span><span class="dsc-slot-label">Добавить фото</span>' +
        '</div>';
      }
    }

    el.innerHTML =
      '<div class="dsc-head">' +
        '<div class="discount-title">Витрина десертов</div>' +
        '<div class="discount-hint">' + (updated
          ? 'Обновлено: ' + esc(updated)
          : (published.length
            ? 'Опубликовано фото: ' + published.length + ' из 4.'
            : 'Пока нет опубликованных фотографий.')) + '</div>' +
      '</div>' +
      '<div class="dsc-grid">' + slots + '</div>' +
      '<div class="dsc-info">' +
        '<button class="dsc-pick" id="dsc-pick" type="button"' + (canAdd ? '' : ' disabled') + '>' +
          '<span id="dsc-pick-hint">' + (canAdd
            ? 'Добавить фотографии (JPG / PNG / WebP, до 4 штук)'
            : 'Выбраны все 4 фотографии') + '</span>' +
        '</button>' +
        '<input type="file" id="dsc-photo" accept="image/jpeg,image/png,image/webp" multiple hidden>' +
        '<div class="dsc-actions">' +
          '<button class="btn-gold" type="button" id="dsc-publish"' + (pending.length ? '' : ' disabled') + '>Опубликовать' + (pending.length ? ' (' + pending.length + ')' : '') + '</button>' +
          (published.length ? '<button class="btn-ghost" type="button" id="dsc-delete">Удалить все фотографии</button>' : '') +
        '</div>' +
        '<div class="dsc-note">Можно загрузить до 4 фотографий. Публикация заменяет текущую витрину. Старые фото удаляются только после успешной публикации.</div>' +
      '</div>';
  }

  function handleDscPhoto(fileList) {
    var files = Array.prototype.slice.call(fileList || []).slice(0, 4);
    if (!files.length) return;
    var pending = (state.dscPhotos || []).slice();
    var remaining = 4 - (dscPublished().length + pending.length);
    if (remaining <= 0) { toast('Уже выбраны все 4 фотографии', 'error'); return; }
    files = files.slice(0, remaining);

    for (var i = 0; i < files.length; i++) {
      if (!/^image\/(jpeg|png|webp)$/.test(files[i].type)) {
        toast('Допустимы только JPG, PNG или WebP.', 'error');
        return;
      }
    }

    toast('Обрабатываем фотографии…');
    var queue = files.slice();
    function next() {
      if (!queue.length) { renderDessertShowcase(); toast('Фотографии выбраны — нажмите «Опубликовать»', 'ok'); return; }
      var file = queue.shift();
      var reader = new FileReader();
      reader.onload = function () {
        var dataUrl = String(reader.result || '');
        if (!dataUrl) { toast('Не удалось прочитать фото.', 'error'); next(); return; }
        dscProcessPhoto(dataUrl, function (out) {
          if (!out) { toast('Не удалось обработать фото. Пропущено.', 'error'); next(); return; }
          pending.push(out);
          state.dscPhotos = pending;
          next();
        });
      };
      reader.onerror = function () { toast('Не удалось прочитать фото.', 'error'); next(); };
      reader.readAsDataURL(file);
    }
    next();
  }

  // Приводит фото к горизонтальному кадру 16:9 (центральный кроп), масштабирует
  // до 1600px и сохраняет в JPEG, при необходимости снижая качество под лимит 5 МБ.
  function dscProcessPhoto(dataUrl, cb) {
    var img = new Image();
    img.onload = function () {
      try {
        var MAX = 1600;
        var RATIO = 16 / 9;
        var w = img.naturalWidth || img.width;
        var h = img.naturalHeight || img.height;
        if (!w || !h) { cb(null); return; }
        var sx = 0, sy = 0, sw = w, sh = h;
        if (w / h > RATIO) { sw = h * RATIO; sx = (w - sw) / 2; }
        else { sh = w / RATIO; sy = (h - sh) / 2; }
        var cw = Math.max(1, Math.min(MAX, Math.round(sw)));
        var ch = Math.max(1, Math.round(cw / RATIO));
        var canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        var ctx = canvas.getContext('2d');
        if (!ctx) { cb(null); return; }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
        var out = '';
        var qs = [0.9, 0.8, 0.7, 0.55, 0.4];
        for (var i = 0; i < qs.length; i++) {
          out = canvas.toDataURL('image/jpeg', qs[i]);
          if (out.length <= 6500000) break;
        }
        if (!out || out.length > 7000000) { cb(null); return; }
        cb(out);
      } catch (e) {
        cb(null);
      }
    };
    img.onerror = function () { cb(null); };
    img.src = dataUrl;
  }

  function dscRemovePending(i) {
    var pending = (state.dscPhotos || []).slice();
    pending.splice(i, 1);
    state.dscPhotos = pending;
    renderDessertShowcase();
  }

  function dscRemovePublished(i) {
    var btn = document.getElementById('dsc-publish');
    var del = document.getElementById('dsc-delete');
    if (btn) btn.disabled = true;
    if (del) del.disabled = true;
    saveDessertShowcase({ action: 'remove', index: i }).then(function (res) {
      if (res.ok) {
        state.dessertShowcase = (res.data && res.data.showcase) ? res.data.showcase : null;
        renderDessertShowcase();
        toast('Фотография удалена', 'ok');
      } else {
        toast(res.data && res.data.error ? res.data.error : 'Не удалось удалить', 'error');
        renderDessertShowcase();
      }
    }).catch(function () {
      toast('Не удалось удалить', 'error');
      renderDessertShowcase();
    });
  }

  // Публикация — сразу по нажатию (двухшаговое подтверждение оставлено только для удаления).
  function submitDscPublish() {
    var pending = state.dscPhotos || [];
    if (!pending.length) { toast('Сначала выберите фотографии', 'error'); return; }
    doDscPublish();
  }
  function doDscPublish() {
    var btn = document.getElementById('dsc-publish');
    var del = document.getElementById('dsc-delete');
    if (btn) btn.disabled = true;
    if (del) del.disabled = true;
    toast('Публикуем фотографии…');

    saveDessertShowcase({ action: 'publish', photos: (state.dscPhotos || []).slice() }).then(function (res) {
      if (res.ok) {
        state.dessertShowcase = (res.data && res.data.showcase) ? res.data.showcase : { photo_urls: [], updated_at: new Date().toISOString() };
        state.dscPhotos = [];
        renderDessertShowcase();
        toast('Фотографии опубликованы', 'ok');
      } else {
        toast(res.data && res.data.error ? res.data.error : 'Не удалось опубликовать', 'error');
        renderDessertShowcase();
      }
    }).catch(function () {
      toast('Не удалось опубликовать', 'error');
      renderDessertShowcase();
    });
  }

  // Удаление — двухшаговое подтверждение.
  function submitDscDelete() {
    armDelete(document.getElementById('dsc-delete'), function () { doDscDelete(); }, 'Точно удалить всю витрину?');
  }
  function doDscDelete() {
    var btn = document.getElementById('dsc-publish');
    var del = document.getElementById('dsc-delete');
    if (btn) btn.disabled = true;
    if (del) del.disabled = true;

    saveDessertShowcase({ action: 'delete' }).then(function (res) {
      if (res.ok) {
        state.dessertShowcase = null;
        state.dscPhotos = [];
        renderDessertShowcase();
        toast('Витрина удалена', 'ok');
      } else {
        toast(res.data && res.data.error ? res.data.error : 'Не удалось удалить', 'error');
        renderDessertShowcase();
      }
    }).catch(function () {
      toast('Не удалось удалить', 'error');
      renderDessertShowcase();
    });
  }

  function setAnaRange(days) {
    if (!days) { state.anaFrom = ''; state.anaTo = ''; return; }
    var to = new Date();
    var from = new Date(to.getTime() - (days - 1) * 86400000);
    function ymd(dt) {
      return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
    }
    state.anaTo = ymd(to);
    state.anaFrom = ymd(from);
  }
  function syncAnaInputs() {
    document.getElementById('ana-from').value = state.anaFrom;
    document.getElementById('ana-to').value = state.anaTo;
  }
  function applyAnalytics() {
    var f = document.getElementById('ana-from');
    var t = document.getElementById('ana-to');
    state.anaFrom = f && f.value ? f.value : '';
    state.anaTo = t && t.value ? t.value : '';
    var btn = document.getElementById('btn-ana-apply');
    if (btn) { btn.disabled = true; btn.textContent = 'Считаем…'; }
    loadAnalytics().then(function (res) {
      if (btn) { btn.disabled = false; btn.textContent = 'Показать'; }
      if (res.ok) { state.analytics = res.data; renderAnalytics(); }
      else {
        toast('Не удалось рассчитать аналитику' + (res.data && res.data.error ? ': ' + res.data.error : ''), 'error');
      }
    }).catch(function () {
      if (btn) { btn.disabled = false; btn.textContent = 'Показать'; }
      toast('Ошибка сети при расчёте аналитики', 'error');
    });
  }

  /* ---------- admin identity ---------- */
  function renderAdminIdentity() {
    var name = 'Владелец', avatar = 'V';
    try {
      var u = (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initDataUnsafe)
        ? window.Telegram.WebApp.initDataUnsafe.user : null;
      if (u) {
        name = u.first_name + (u.last_name ? ' ' + u.last_name : '');
        avatar = u.first_name.charAt(0).toUpperCase();
      }
    } catch (e) { /* ignore */ }
    document.getElementById('admin-name').textContent = name;
    document.getElementById('admin-avatar').textContent = avatar;
  }

  /* ---------- boot / refresh ---------- */
  function setRefreshBusy(busy) {
    var btn = document.getElementById('btn-refresh');
    if (!btn) return;
    if (busy) {
      btn.disabled = true;
      btn.innerHTML = '<span class="mini-spinner"></span> Обновление…';
    } else {
      btn.disabled = false;
      btn.textContent = 'Обновить';
    }
  }

  function boot() {
    var tg = (window.Telegram && window.Telegram.WebApp) ? window.Telegram.WebApp : null;
    if (tg) {
      try {
        tg.ready();
        tg.expand();
        if (typeof tg.disableVerticalSwipes === 'function') { try { tg.disableVerticalSwipes(); } catch (e) {} }
        if (typeof tg.setHeaderColor === 'function') { try { tg.setHeaderColor('#F6F1E7'); } catch (e) {} }
        if (typeof tg.setBackgroundColor === 'function') { try { tg.setBackgroundColor('#F6F1E7'); } catch (e) {} }
      } catch (e) { /* ignore */ }
    }

    renderAdminIdentity();

    // Восстанавливаем текущий раздел из hash (переживает перезагрузку страницы).
    // replaceState фиксирует hash у админ-записи в истории, чтобы системный «Назад»
    // не уводил в клиентское меню (index.html) на общем origin.
    var initialSection = hashSection() || 'orders';
    applySection(initialSection, false);
    writeHash(initialSection, true);

    var buildTag = document.getElementById('build-tag');
    if (buildTag) buildTag.textContent = 'build 12 · 30.11.2026 · js ok';

    if (!MOCK && !initData()) {
      showGate('Откройте панель из Telegram.<br><br>Эта панель доступна только владельцу через Telegram Mini App. ' +
        'Авторизация выполняется автоматически по вашему Telegram-аккаунту.', true);
      return;
    }

    refresh(true);
  }

  function refresh(initial) {
    if (state.loading) return;
    state.loading = true;
    if (initial) {
      showGate('<div class="spinner"></div>Проверка доступа…', false);
    } else {
      setRefreshBusy(true);
    }
    Promise.all([loadOrders(), loadBanks(), loadCustomers(), loadReviews(), loadMenu(), loadBannersAdmin(), loadCampaignsAdmin(), loadAnalytics(), loadDiscount(), loadChatThreads(), loadDessertShowcase()]).then(function (results) {
      var ord = results[0], banks = results[1], cust = results[2], rev = results[3], menu = results[4], banners = results[5], campaigns = results[6], analytics = results[7], discount = results[8], threads = results[9], dsc = results[10];
      state.loading = false;
      if (!initial) setRefreshBusy(false);

      // Отказ авторизации: подпись валидна, но ID не в белом списке.
      if (!ord.ok && (ord.http === 401 || ord.http === 403)) {
        showGate('<b>Доступ запрещён.</b><br><br>Ваш Telegram-аккаунт не входит в список администраторов.<br><br>' +
          'Откройте панель из Telegram от имени владельца и повторите вход.', true);
        return;
      }

      // Сетевой таймаут авторизующего запроса: сервер не ответил за 10 секунд.
      if (ord.timedOut) {
        showGate('<b>Сервер не ответил за 10 секунд.</b><br><br>Проверьте соединение с интернетом и повторите вход.', true);
        return;
      }

      if (!ord.ok && initial) {
        showGate('Не удалось подключиться к серверу.<br><br>' +
          esc(ord.data && ord.data.error ? ord.data.error : 'Проверьте соединение.') +
          '<br><br>Попробуйте ещё раз.', true);
        return;
      }

      hideGate();
      state.authorized = true;

      if (ord.ok && Array.isArray(ord.data.orders)) applyOrders(ord.data.orders);
      if (banks.ok && Array.isArray(banks.data.banks)) state.banks = banks.data.banks;
      if (cust.ok && Array.isArray(cust.data.customers)) state.customers = cust.data.customers;
      if (rev.ok && Array.isArray(rev.data.reviews)) {
        state.reviews = rev.data.reviews;
        state.reviewStats = rev.data.stats || state.reviewStats;
      }
      if (menu.ok && menu.payload) state.menu = menu.payload;
      if (banners.ok && Array.isArray(banners.data.banners)) {
        state.banners = banners.data.banners;
        state.bannerStats = banners.data.stats || state.bannerStats;
      }
      if (campaigns.ok && Array.isArray(campaigns.data.campaigns)) {
        state.campaigns = campaigns.data.campaigns;
        state.campaignStats = campaigns.data.stats || state.campaignStats;
        state.campaignHistory = campaigns.data.history || [];
      }
      if (analytics && analytics.ok) {
        state.analytics = analytics.data;
      }
      if (discount && discount.ok && discount.data && discount.data.discount) {
        state.discount = discount.data.discount;
      }
      if (threads && threads.ok && Array.isArray(threads.data.threads)) {
        state.chatThreads = threads.data.threads || [];
      }
      if (dsc && dsc.ok) {
        state.dessertShowcase = dsc.data.showcase || null;
      }

      renderOrders();
      renderBanks();
      renderCustomers();
      renderReviews();
      renderMenu();
      renderBanners();
      renderCampaigns();
      renderAnalytics();
      renderDiscount();
      renderDessertShowcase();
      renderChatThreads();
      updateChatBadge();
    }).catch(function () {
      state.loading = false;
      if (!initial) setRefreshBusy(false);
      if (initial) showGate('Не удалось подключиться к серверу.<br><br>Проверьте соединение и повторите.', true);
    });
  }

  // Фоновое обновление заказов без блокировки интерфейса.
  var pollOrdersBusy = false;
  function pollOrders() {
    if (!state.authorized || state.loading || document.hidden || pollOrdersBusy) return;
    pollOrdersBusy = true;
    loadOrders().then(function (res) {
      pollOrdersBusy = false;
      if (res.ok && Array.isArray(res.data.orders)) applyOrders(res.data.orders);
    }).catch(function () { pollOrdersBusy = false; });
    // Если открыт раздел «Клиенты» — фоном обновляем и клиентскую базу.
    var cs = document.getElementById('section-customers');
    if (cs && cs.classList.contains('active')) {
      loadCustomers().then(function (res) {
        if (res.ok && Array.isArray(res.data.customers)) {
          state.customers = res.data.customers;
          renderCustomers();
        }
      }).catch(function () { /* ignore */ });
    }
    // Если открыт раздел «Отзывы» — фоном обновляем и список отзывов.
    var rs = document.getElementById('section-reviews');
    if (rs && rs.classList.contains('active')) {
      loadReviews().then(function (res) {
        if (res.ok && Array.isArray(res.data.reviews)) {
          state.reviews = res.data.reviews;
          state.reviewStats = res.data.stats || state.reviewStats;
          renderReviews();
        }
      }).catch(function () { /* ignore */ });
    }
    // Если открыт раздел «Меню» — фоном обновляем меню (статусы NEW могут меняться).
    var ms = document.getElementById('section-menu');
    if (ms && ms.classList.contains('active')) {
      loadMenu().then(function (res) {
        if (res.ok && res.payload) {
          state.menu = res.payload;
          renderMenu();
        }
      }).catch(function () { /* ignore */ });
    }
    // Если открыт раздел «Баннеры» — фоном обновляем статистику и список.
    var bs = document.getElementById('section-banners');
    if (bs && bs.classList.contains('active')) {
      loadBannersAdmin().then(function (res) {
        if (res.ok && Array.isArray(res.data.banners)) {
          state.banners = res.data.banners;
          state.bannerStats = res.data.stats || state.bannerStats;
          renderBanners();
        }
      }).catch(function () { /* ignore */ });
    }
    // Если открыт раздел «Автоматические рассылки» — фоном обновляем статистику и историю.
    var cps = document.getElementById('section-campaigns');
    if (cps && cps.classList.contains('active')) {
      loadCampaignsAdmin().then(function (res) {
        if (res.ok && Array.isArray(res.data.campaigns)) {
          state.campaigns = res.data.campaigns;
          state.campaignStats = res.data.stats || state.campaignStats;
          state.campaignHistory = res.data.history || [];
          renderCampaigns();
        }
      }).catch(function () { /* ignore */ });
    }
    // Если открыт раздел «Аналитика» — фоном обновляем показатели (заказы могли измениться).
    var ans = document.getElementById('section-analytics');
    if (ans && ans.classList.contains('active')) {
      loadAnalytics().then(function (res) {
        if (res.ok) {
          state.analytics = res.data;
          renderAnalytics();
        }
      }).catch(function () { /* ignore */ });
    }
  }

  /* ---------- Vanilla Chat (messages) ---------- */
  var CHAT_PAGE = 50;
  var PHOTO_MIMES = { 'image/jpeg': 1, 'image/png': 1, 'image/webp': 1 };
  var PHOTO_MAX = 5 * 1024 * 1024;
  var VOICE_MAX = 8 * 1024 * 1024;

  function staffName() {
    try {
      var u = (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initDataUnsafe)
        ? window.Telegram.WebApp.initDataUnsafe.user : null;
      if (u) return u.first_name + (u.last_name ? ' ' + u.last_name : '');
    } catch (e) { /* ignore */ }
    return 'Сотрудник';
  }

  function chatMsgTs(m) {
    var t = m && m.created_at ? Date.parse(m.created_at) : 0;
    return isNaN(t) ? 0 : t;
  }

  function chatStatusLabel(s) { return statusInfo(s).label; }

  function filteredChatThreads() {
    var q = state.chatSearch.trim().toLowerCase();
    return state.chatThreads.filter(function (t) {
      if (state.chatFilter === 'unread' && !(t.unread > 0)) return false;
      if (state.chatFilter === 'active' && ['new', 'accepted', 'cooking', 'ready', 'delivering'].indexOf(t.order_status) < 0) return false;
      if (q) {
        var hay = [t.customer_name, t.contact_name, t.order_short, t.order_id].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  function chatThreadHtml(t) {
    var last = t.last_message_type === 'photo' ? '📷 Фото'
      : t.last_message_type === 'voice' ? '🎤 Голосовое'
      : (t.last_message_text || '');
    var mediaCls = (t.last_message_type === 'photo' || t.last_message_type === 'voice') ? ' media' : '';
    var name = t.customer_name || t.contact_name || 'Клиент';
    var badge = t.unread > 0 ? '<span class="chat-thread-badge">' + esc(t.unread) + '</span>' : '';
    return '<button class="chat-thread" type="button" data-chat-order-id="' + esc(t.order_id) + '">' +
      '<span class="chat-thread-top">' +
        '<span class="chat-thread-name">' + esc(name) + '</span>' +
        '<span class="chat-thread-order">#' + esc(t.order_short || '') + '</span>' +
        '<span class="chat-thread-time">' + esc(fmtTime(t.last_message_at)) + '</span>' +
      '</span>' +
      '<span class="chat-thread-bottom">' +
        '<span class="chat-thread-last' + mediaCls + '">' + esc(last) + '</span>' + badge +
      '</span>' +
    '</button>';
  }

  function renderChatThreads() {
    var el = document.getElementById('chat-threads');
    if (!el) return;
    var list = filteredChatThreads();
    if (!list.length) {
      el.innerHTML = '<div class="chat-thread-empty">' +
        (state.chatSearch || state.chatFilter !== 'all' ? 'Ничего не найдено' : 'Сообщений пока нет') +
        '</div>';
      return;
    }
    el.innerHTML = list.map(chatThreadHtml).join('');
    var active = state.chatOrderId;
    Array.prototype.forEach.call(el.children, function (b) {
      b.classList.toggle('active', b.getAttribute('data-chat-order-id') === active);
    });
  }

  function updateChatBadge() {
    var el = document.getElementById('messages-count');
    if (!el) return;
    var unread = 0;
    state.chatThreads.forEach(function (t) { if (t.unread > 0) unread++; });
    el.textContent = String(unread);
    el.style.display = unread > 0 ? '' : 'none';
  }

  var chatThreadsLoading = false;
  function refreshChatThreads() {
    if (chatThreadsLoading) return;
    chatThreadsLoading = true;
    loadChatThreads().then(function (r) {
      chatThreadsLoading = false;
      if (r.ok && Array.isArray(r.data.threads)) {
        state.chatThreads = r.data.threads || [];
        updateChatBadge();
        if (state.section === 'messages') renderChatThreads();
      }
    }).catch(function () { chatThreadsLoading = false; });
  }

  function chatMessageHtml(m) {
    var cls = m.sender_type === 'customer' ? 'from-customer' : 'from-staff';
    var time = fmtTime(m.created_at);
    var sender = m.sender_type === 'staff' ? (m.sender_name || staffName()) : (m.sender_name || 'Клиент');
    var body = '';
    var src = m.signed_url || m.local_data_url || '';

    if (m.message_type === 'photo') {
      body = '<a class="msg-media" data-photo="' + esc(src) + '"><img src="' + esc(src) + '" decoding="async" alt="Фото" loading="lazy"></a>';
    } else if (m.message_type === 'voice') {
      var dur = m.duration ? fmtClock(m.duration) : 'Голосовое';
      var hint = src ? 'Прослушать' : 'Загрузка…';
      body = '<div class="msg-voice" data-voice="' + esc(src) + '">' +
        '<span class="vw-play"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>' +
        '<span class="vw-meta"><span class="vw-dur">' + esc(dur) + '</span><span class="vw-hint">' + esc(hint) + '</span></span>' +
      '</div>';
    } else {
      body = '<div class="msg-bubble">' + esc(m.text || '') + '</div>';
    }

    var stateHtml = '';
    if (m.state === 'pending') {
      stateHtml = '<span class="msg-state pending">Отправка…</span>';
    } else if (m.state === 'error') {
      stateHtml = '<button class="msg-state error" type="button" data-retry="' + esc(m.client_token || '') + '">Не отправлено · нажмите</button>';
    } else if (m.sender_type === 'staff') {
      stateHtml = '<span class="msg-state read">Отправлено</span>';
    }

    return '<div class="msg ' + cls + '" data-key="' + esc(m.id || ('token:' + m.client_token) || '') + '">' +
      body +
      '<div class="msg-meta"><span>' + esc(time) + '</span><span class="msg-sender">' + esc(sender) + '</span>' + stateHtml + '</div>' +
    '</div>';
  }

  function renderChatMessages(stick) {
    var list = document.getElementById('chat-convo-messages');
    if (!list) return;
    if (typeof stick === 'undefined') stick = true;
    var shouldStick = stick && (list.scrollTop + list.clientHeight >= list.scrollHeight - 80);
    if (!state.chatMessages.length) {
      list.innerHTML = '<div class="chat-thread-empty">Здесь пока тихо — ответьте клиенту.</div>';
      return;
    }
    list.innerHTML = state.chatMessages.map(chatMessageHtml).join('');
    if (shouldStick) list.scrollTop = list.scrollHeight;
  }

  function updateChatHeader() {
    var o = state.chatOrder;
    if (!o) return;
    var title = document.getElementById('chat-convo-title');
    var sub = document.getElementById('chat-convo-sub');
    updateChatTgButton();
    if (title) title.textContent = 'Заказ № ' + (o.short_id || String(o.id).slice(0, 8));
    if (sub) {
      var parts = [];
      if (o.contact_name) parts.push(o.contact_name);
      parts.push(chatStatusLabel(o.status));
      sub.textContent = parts.join(' · ');
    }
  }

  function chatTelegramIdForOrder(orderId) {
    if (!orderId) return '';
    // 1) Напрямую из заказа (list-orders отдаёт customer_telegram_id).
    var o = findOrder(orderId);
    if (o && o.customer_telegram_id) return String(o.customer_telegram_id);
    // 2) Через чат-тред и список клиентов.
    var cid = null;
    for (var i = 0; i < state.chatThreads.length; i++) {
      if (state.chatThreads[i].order_id === orderId) { cid = state.chatThreads[i].customer_id; break; }
    }
    if (!cid) return '';
    for (var j = 0; j < state.customers.length; j++) {
      var c = state.customers[j];
      if (c.id === cid && c.telegram_id) return String(c.telegram_id);
    }
    return '';
  }

  function chatCustomerTelegramId() {
    return chatTelegramIdForOrder(state.chatOrderId);
  }

  function updateChatTgButton() {
    var btn = document.getElementById('chat-open-tg');
    if (!btn) return;
    btn.hidden = !chatCustomerTelegramId();
  }

  function openTelegramChatWithUser(id) {
    if (!id) return false;
    var url = 'tg://user?id=' + encodeURIComponent(id);
    // Внутри Telegram WebView (mini app) — штатный метод.
    if (window.Telegram && window.Telegram.WebApp && typeof window.Telegram.WebApp.openTelegramLink === 'function') {
      try {
        window.Telegram.WebApp.openTelegramLink(url);
        return true;
      } catch (e) { /* продолжим через обычный deep link */ }
    }
    // Обычный браузер / десктоп: открываем tg:// deep link (Telegram Desktop / мобильный Telegram).
    try {
      var a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return true;
    } catch (e) {
      return false;
    }
  }

  function chatOpenTelegram() {
    openTelegramChatWithUser(chatCustomerTelegramId());
  }

  function chatMergeServer(incoming) {
    var confirmed = {};
    incoming.forEach(function (m) { if (m.client_token) confirmed[m.client_token] = true; });
    var pending = state.chatMessages.filter(function (m) {
      return !m.id && m.client_token && !confirmed[m.client_token];
    });
    var byId = {};
    state.chatMessages.forEach(function (m) { if (m.id) byId[m.id] = m; });
    incoming.forEach(function (m) { if (m.id) byId[m.id] = m; });
    var arr = pending.concat(Object.keys(byId).map(function (k) { return byId[k]; }));
    arr.sort(function (a, b) { return chatMsgTs(a) - chatMsgTs(b); });
    state.chatMessages = arr;
  }

  function findChatPending(token) {
    for (var i = 0; i < state.chatMessages.length; i++) {
      if (state.chatMessages[i].client_token === token) return state.chatMessages[i];
    }
    return null;
  }

  var chatPolling = false;
  var chatPollQueued = false;
  function chatPollMessages() {
    if (!state.chatOrderId || document.hidden) return;
    if (chatPolling) { chatPollQueued = true; return; }
    chatPolling = true;
    chatGetMessages(state.chatOrderId, { limit: CHAT_PAGE }).then(function (res) {
      chatPolling = false;
      if (chatPollQueued) { chatPollQueued = false; chatPollMessages(); }
      if (!res.ok) return;
      if (res.order) { state.chatOrder = res.order; updateChatHeader(); }
      chatMergeServer(res.messages || []);
      state.chatHasMore = res.has_more === true;
      renderChatMessages(true);
      refreshChatThreads();
    }).catch(function () {
      chatPolling = false;
      if (chatPollQueued) { chatPollQueued = false; chatPollMessages(); }
    });
  }

  function loadChatOlder() {
    if (!state.chatOrderId || !state.chatHasMore || state.chatLoadingOlder) return;
    var oldest = null;
    state.chatMessages.forEach(function (m) {
      var t = chatMsgTs(m);
      if (oldest === null || t < oldest) oldest = t;
    });
    if (oldest === null) return;
    state.chatLoadingOlder = true;
    var list = document.getElementById('chat-convo-messages');
    var prevH = list ? list.scrollHeight : 0;
    chatGetMessages(state.chatOrderId, { limit: CHAT_PAGE, before: new Date(oldest).toISOString() }).then(function (res) {
      state.chatLoadingOlder = false;
      if (!res.ok) return;
      chatMergeServer(res.messages || []);
      state.chatHasMore = res.has_more === true;
      renderChatMessages(false);
      if (list) {
        requestAnimationFrame(function () { list.scrollTop = list.scrollHeight - prevH; });
      }
    }).catch(function () { state.chatLoadingOlder = false; });
  }

  function openChatThread(orderId) {
    if (!orderId) return;
    chatStopRecording(true);
    chatStopAudio();
    state.chatOrderId = orderId;
    updateChatTgButton();
    state.chatOrder = null;
    state.chatMessages = [];
    state.chatHasMore = false;
    state.chatLoadingOlder = false;

    var empty = document.getElementById('chat-convo-empty');
    var body = document.getElementById('chat-convo-body');
    if (empty) empty.hidden = true;
    if (body) body.hidden = false;
    var admin = document.querySelector('.chat-admin');
    if (admin) admin.classList.add('convo-open');

    var title = document.getElementById('chat-convo-title');
    var sub = document.getElementById('chat-convo-sub');
    if (title) title.textContent = 'Заказ';
    if (sub) sub.textContent = 'Загрузка…';
    var list = document.getElementById('chat-convo-messages');
    if (list) list.innerHTML = '';

    // Оптимистично гасим unread у выбранного диалога.
    state.chatThreads.forEach(function (t) { if (t.order_id === orderId) t.unread = 0; });
    renderChatThreads();
    updateChatBadge();
    chatMarkRead(orderId).catch(function () { /* ignore */ });

    connectChatRealtime();

    chatGetMessages(orderId, { limit: CHAT_PAGE }).then(function (res) {
      if (!res.ok) {
        if (sub) sub.textContent = 'Не удалось загрузить';
        if (list) list.innerHTML = '<div class="chat-thread-empty">Переписка недоступна.</div>';
        return;
      }
      if (res.order) { state.chatOrder = res.order; updateChatHeader(); }
      chatMergeServer(res.messages || []);
      state.chatHasMore = res.has_more === true;
      renderChatMessages(true);
    }).catch(function () {
      if (sub) sub.textContent = 'Ошибка сети';
    });

    var input = document.getElementById('chat-admin-input');
    if (input) { input.value = ''; autoGrowChat(); updateChatSendBtn(); }
  }

  function closeChatThread() {
    chatStopRecording(true);
    chatStopAudio();
    closeChatRealtime();
    state.chatOrderId = null;
    state.chatOrder = null;
    state.chatMessages = [];
    state.chatHasMore = false;
    var empty = document.getElementById('chat-convo-empty');
    var body = document.getElementById('chat-convo-body');
    if (empty) empty.hidden = false;
    if (body) body.hidden = true;
    var admin = document.querySelector('.chat-admin');
    if (admin) admin.classList.remove('convo-open');
    renderChatThreads();
  }

  function chatOpenOrder() {
    if (!state.chatOrderId) return;
    var orderId = state.chatOrderId;
    setSection('orders');
    requestAnimationFrame(function () {
      var card = document.querySelector('[data-id="' + orderId + '"]');
      if (card) {
        try { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
        catch (e) { card.scrollIntoView(); }
        card.classList.add('flash');
        setTimeout(function () { card.classList.remove('flash'); }, 2000);
      }
    });
  }

  /* ---------- Chat: Realtime ---------- */
  var rtClient = null;
  var rtChannel = null;
  var rtConnecting = false;
  var rtActive = false;
  var rtRetryTimer = null;
  var rtEpoch = 0;
  var supabaseJsPromise = null;

  function loadSupabaseJs() {
    if (!supabaseJsPromise) {
      supabaseJsPromise = import('https://esm.sh/@supabase/supabase-js@2.45.0')
        .then(function (mod) { return mod; })
        .catch(function () { supabaseJsPromise = null; throw new Error('supabase-js load failed'); });
    }
    return supabaseJsPromise;
  }

  function getCreateClient(mod) {
    if (!mod) return null;
    if (typeof mod.createClient === 'function') return mod.createClient;
    if (mod.default && typeof mod.default.createClient === 'function') return mod.default.createClient;
    return null;
  }

  function clearRealtimeRetry() {
    if (rtRetryTimer) { clearTimeout(rtRetryTimer); rtRetryTimer = null; }
  }

  function scheduleRealtimeRetry() {
    clearRealtimeRetry();
    rtRetryTimer = setTimeout(function () {
      if (state.authorized && state.chatOrderId) connectChatRealtime();
    }, 15000);
  }

  function closeChatRealtimeChannel() {
    rtActive = false;
    if (rtChannel) {
      try { if (rtClient) rtClient.removeChannel(rtChannel); } catch (e) { /* ignore */ }
      rtChannel = null;
    }
  }

  function closeChatRealtime() {
    rtEpoch++;
    clearRealtimeRetry();
    rtConnecting = false;
    closeChatRealtimeChannel();
  }

  function chatRtChange(payload) {
    if (!payload || !payload.table) return;
    var row = payload.new || payload.old;
    if (!row || !row.order_id || String(row.order_id) !== String(state.chatOrderId)) return;
    if (payload.event === 'DELETE') {
      if (row.id) {
        state.chatMessages = state.chatMessages.filter(function (m) { return m.id !== row.id; });
        renderChatMessages(true);
        refreshChatThreads();
      }
      return;
    }
    if (row.message_type === 'text') {
      chatMergeServer([row]);
      renderChatMessages(true);
      refreshChatThreads();
    } else {
      // фото/голосовое: в Realtime-строке нет signed_url — подтягиваем один раз.
      chatPollMessages();
    }
  }

  function connectChatRealtime() {
    var orderId = state.chatOrderId;
    if (!orderId) return;
    if (rtConnecting || rtActive) return;

    rtConnecting = true;
    clearRealtimeRetry();
    closeChatRealtimeChannel();

    var epoch = ++rtEpoch;
    var wanted = orderId;

    chatTokenRequest().then(function (res) {
      if (epoch !== rtEpoch) return;
      if (!res || !res.ok || !res.token) {
        rtConnecting = false;
        scheduleRealtimeRetry();
        return;
      }
      var token = res.token;
      loadSupabaseJs().then(function (mod) {
        if (epoch !== rtEpoch) return;
        var createClient = getCreateClient(mod);
        if (!createClient) {
          rtConnecting = false;
          scheduleRealtimeRetry();
          return;
        }
        if (!rtClient) {
          rtClient = createClient(SUPABASE_URL, ANON_KEY, {
            auth: { persistSession: false, autoRefreshToken: false }
          });
        }
        try { rtClient.realtime.setAuth(token); } catch (e) { /* ignore */ }

        var channel = rtClient.channel('order-messages-admin-' + wanted);
        rtChannel = channel;
        channel
          .on('postgres_changes', {
            event: '*',
            schema: 'public',
            table: 'order_messages',
            filter: 'order_id=eq.' + wanted
          }, chatRtChange)
          .subscribe(function (status) {
            if (epoch !== rtEpoch) return;
            if (status === 'SUBSCRIBED') {
              rtActive = true;
              rtConnecting = false;
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
              rtActive = false;
              rtConnecting = false;
              scheduleRealtimeRetry();
            }
          });
      }).catch(function () {
        if (epoch !== rtEpoch) return;
        rtConnecting = false;
        scheduleRealtimeRetry();
      });
    }).catch(function () {
      if (epoch !== rtEpoch) return;
      rtConnecting = false;
      scheduleRealtimeRetry();
    });
  }

  /* ---------- Chat: отправка ---------- */
  function chatReconcileSend(token, res, local) {
    if (res && res.ok) {
      state.chatMessages = state.chatMessages.filter(function (m) { return m.client_token !== token; });
      if (res.message) {
        res.message.client_token = token;
        if (local && local.data_url) res.message.local_data_url = local.data_url;
        if (local && local.duration) res.message.duration = local.duration;
        chatMergeServer([res.message]);
      }
      renderChatMessages(true);
      refreshChatThreads();
      return true;
    }
    var q = findChatPending(token);
    if (q) q.state = 'error';
    renderChatMessages(true);
    var err = res && res.data && res.data.error ? res.data.error : 'Ошибка';
    toast((res && (res.http === 401 || res.http === 403)) ? 'Доступ запрещён' : 'Не удалось отправить: ' + err, 'error');
    return false;
  }

  function chatSendText() {
    var input = document.getElementById('chat-admin-input');
    if (!input || !state.chatOrderId) return;
    var text = input.value.replace(/\s+$/, '');
    if (!text.trim()) return;
    input.value = '';
    autoGrowChat();
    updateChatSendBtn();
    var token = genToken();
    state.chatMessages.push({
      client_token: token, sender_type: 'staff', message_type: 'text',
      text: text.trim(), created_at: new Date().toISOString(), state: 'pending',
    });
    renderChatMessages(true);
    chatSendMessage({ order_id: state.chatOrderId, message_type: 'text', text: text.trim(), client_token: token })
      .then(function (res) { chatReconcileSend(token, res, null); });
  }

  function chatRetrySend(token) {
    var p = findChatPending(token);
    if (!p || !state.chatOrderId) return;
    p.state = 'pending';
    renderChatMessages(true);
    var payload = { order_id: state.chatOrderId, message_type: p.message_type, client_token: token };
    if (p.message_type === 'text') payload.text = p.text;
    else { payload.file = p.local_data_url; payload.mime = p.local_mime; }
    chatSendMessage(payload).then(function (res) {
      chatReconcileSend(token, res, { data_url: p.local_data_url, duration: p.duration });
    });
  }

  function chatBlobToDataURL(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result || '')); };
      r.onerror = function () { reject(r.error); };
      r.readAsDataURL(blob);
    });
  }

  function chatHandlePhotoFile(file) {
    if (!file || !state.chatOrderId) return;
    var type = (file.type || '').toLowerCase();
    if (!PHOTO_MIMES[type]) { toast('Фото: только JPG, PNG или WebP.', 'error'); return; }
    if (file.size > PHOTO_MAX) { toast('Фото не должно превышать 5 МБ.', 'error'); return; }
    chatBlobToDataURL(file).then(function (dataUrl) {
      var token = genToken();
      state.chatMessages.push({
        client_token: token, sender_type: 'staff', message_type: 'photo',
        local_data_url: dataUrl, local_mime: type, created_at: new Date().toISOString(), state: 'pending',
      });
      renderChatMessages(true);
      chatSendMessage({ order_id: state.chatOrderId, message_type: 'photo', file: dataUrl, mime: type, client_token: token })
        .then(function (res) { chatReconcileSend(token, res, { data_url: dataUrl }); });
    });
  }

  function chatPickVoiceMime() {
    if (!window.MediaRecorder) return '';
    var candidates = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg'];
    for (var i = 0; i < candidates.length; i++) {
      try { if (MediaRecorder.isTypeSupported(candidates[i])) return candidates[i]; } catch (e) { /* ignore */ }
    }
    return '';
  }

  function chatStartRecording() {
    if (state.mediaRecorder) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      toast('Запись голоса не поддерживается этим устройством.', 'error');
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var mime = chatPickVoiceMime();
      var opts = {};
      if (mime) opts.mimeType = mime;
      var mr;
      try { mr = new MediaRecorder(stream, opts); } catch (e) { mr = new MediaRecorder(stream); }
      state.mediaRecorder = mr;
      state.recMime = mr.mimeType || mime || 'audio/webm';
      state.recChunks = [];
      mr.ondataavailable = function (e) { if (e.data && e.data.size) state.recChunks.push(e.data); };
      mr.onstop = function () {
        stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { } });
        var blob = new Blob(state.recChunks, { type: state.recMime });
        state.mediaRecorder = null;
        chatOnVoiceRecorded(blob);
      };
      mr.start(250);
      state.recStart = Date.now();
      chatUpdateRecUI();
    }).catch(function () {
      toast('Нет доступа к микрофону.', 'error');
    });
  }

  function chatStopRecording(abort) {
    if (!state.mediaRecorder) { chatUpdateRecUI(); return; }
    if (state.recTimer) { clearInterval(state.recTimer); state.recTimer = null; }
    if (abort) {
      var mr = state.mediaRecorder;
      state.mediaRecorder = null;
      mr.onstop = null;
      try { mr.stop(); } catch (e) { }
      try { mr.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { }
      state.recChunks = [];
      chatUpdateRecUI();
    } else {
      try { state.mediaRecorder.stop(); } catch (e) { }
      chatUpdateRecUI();
    }
  }

  function chatOnVoiceRecorded(blob) {
    var dur = Math.max(1, Math.round((Date.now() - state.recStart) / 1000));
    state.recChunks = [];
    chatUpdateRecUI();
    if (!blob || !blob.size) { toast('Не удалось записать голосовое.', 'error'); return; }
    if (blob.size > VOICE_MAX) { toast('Голосовое не должно превышать 8 МБ.', 'error'); return; }
    chatBlobToDataURL(blob).then(function (dataUrl) {
      if (!state.chatOrderId) return;
      var token = genToken();
      state.chatMessages.push({
        client_token: token, sender_type: 'staff', message_type: 'voice',
        local_data_url: dataUrl, local_mime: state.recMime, duration: dur,
        created_at: new Date().toISOString(), state: 'pending',
      });
      renderChatMessages(true);
      chatSendMessage({ order_id: state.chatOrderId, message_type: 'voice', file: dataUrl, mime: state.recMime, client_token: token })
        .then(function (res) { chatReconcileSend(token, res, { data_url: dataUrl, duration: dur }); });
    });
  }

  function chatUpdateRecUI() {
    var rec = document.getElementById('chat-admin-recorder');
    var mic = document.getElementById('chat-admin-mic');
    var active = !!state.mediaRecorder;
    if (rec) rec.hidden = !active;
    if (mic) mic.classList.toggle('recording', active);
    if (state.recTimer && !active) { clearInterval(state.recTimer); state.recTimer = null; }
    if (active && !state.recTimer) {
      state.recTimer = setInterval(function () {
        var t = document.getElementById('chat-admin-rec-time');
        if (t) t.textContent = fmtClock((Date.now() - state.recStart) / 1000);
      }, 500);
    }
  }

  /* ---------- Chat: просмотр / прослушивание ---------- */
  var chatAudio = null;
  var chatAudioCtx = null;
  var chatOggDecoderPromise = null;

  function chatStopAudio() {
    if (chatAudio) {
      try { if (typeof chatAudio.pause === 'function') chatAudio.pause(); } catch (e) { }
      try { if (typeof chatAudio.stop === 'function') chatAudio.stop(); } catch (e) { }
      chatAudio = null;
    }
    Array.prototype.forEach.call(document.querySelectorAll('.msg-voice.playing'), function (el) {
      el.classList.remove('playing');
    });
  }

  function chatPlayVoice(src, el) {
    if (!src) return;
    chatStopAudio();
    // Разблокируем AudioContext в рамках пользовательского жеста.
    chatGetAudioContext();
    if (chatLooksLikeOgg(src)) {
      chatPlayVoiceWasm(src, el);
    } else {
      chatPlayVoiceNative(src, el);
    }
  }

  function chatPlayVoiceNative(src, el) {
    var a = new Audio(src);
    chatAudio = a;
    if (el) el.classList.add('playing');
    a.onended = function () { if (el) el.classList.remove('playing'); chatAudio = null; };
    a.onerror = function () { if (el) el.classList.remove('playing'); chatAudio = null; };
    var p = a.play();
    if (p && p.catch) p.catch(function () { if (el) el.classList.remove('playing'); });
  }

  function chatPlayVoiceWasm(src, el) {
    if (el) el.classList.add('playing');
    chatLoadOggOpusDecoder().then(function (Decoder) {
      if (!Decoder) { chatPlayVoiceNative(src, el); return; }
      return chatResolveAudioBytes(src).then(function (buf) {
        var decoder = new Decoder();
        return decoder.ready.then(function () {
          var out = decoder.decode(new Uint8Array(buf));
          try { decoder.free(); } catch (e) { }
          return out;
        });
      }).then(function (out) {
        chatPlayPcm(out, el);
      }).catch(function () {
        if (el) el.classList.remove('playing');
        chatPlayVoiceNative(src, el);
      });
    }).catch(function () {
      if (el) el.classList.remove('playing');
      chatPlayVoiceNative(src, el);
    });
  }

  function chatPlayPcm(out, el) {
    var ctx = chatGetAudioContext();
    if (!ctx) throw new Error('no audio context');
    var channels = (out && out.channelData) ? out.channelData : [];
    if (!channels.length || !channels[0].length) throw new Error('empty audio');
    var length = channels[0].length;
    var sampleRate = out.sampleRate || 48000;
    var buffer = ctx.createBuffer(channels.length, length, sampleRate);
    for (var i = 0; i < channels.length; i++) {
      try { buffer.copyToChannel(channels[i], i); } catch (e) { }
    }
    var node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(ctx.destination);
    node.onended = function () { if (el) el.classList.remove('playing'); chatAudio = null; };
    chatAudio = node;
    node.start();
  }

  function chatGetAudioContext() {
    if (!window.AudioContext && !window.webkitAudioContext) return null;
    if (!chatAudioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      try { chatAudioCtx = new AC(); } catch (e) { return null; }
    }
    if (chatAudioCtx.state === 'suspended') {
      try { chatAudioCtx.resume(); } catch (e) { }
    }
    return chatAudioCtx;
  }

  function chatLoadOggOpusDecoder() {
    if (chatOggDecoderPromise) return chatOggDecoderPromise;
    chatOggDecoderPromise = new Promise(function (resolve) {
      var g = window['ogg-opus-decoder'];
      if (g && typeof g.OggOpusDecoder === 'function') { resolve(g.OggOpusDecoder); return; }
      var settled = false;
      function finish() {
        if (settled) return;
        settled = true;
        var gg = window['ogg-opus-decoder'];
        resolve(gg && typeof gg.OggOpusDecoder === 'function' ? gg.OggOpusDecoder : null);
      }
      var timer = setTimeout(finish, 8000);
      try {
        var s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/ogg-opus-decoder@1.7.5/dist/ogg-opus-decoder.min.js';
        s.async = true;
        s.charset = 'UTF-8';
        s.onload = function () { clearTimeout(timer); finish(); };
        s.onerror = function () { clearTimeout(timer); finish(); };
        document.head.appendChild(s);
      } catch (e) { clearTimeout(timer); finish(); }
    });
    return chatOggDecoderPromise;
  }

  function chatLooksLikeOgg(src) {
    var s = String(src);
    var path = s.split('?')[0].split('#')[0].toLowerCase();
    return path.indexOf('.ogg') >= 0 || path.indexOf('.oga') >= 0 || path.indexOf('.opus') >= 0 ||
      path.indexOf('data:audio/ogg') === 0 || path.indexOf('data:audio/oga') === 0;
  }

  function chatResolveAudioBytes(src) {
    if (String(src).indexOf('data:') === 0) {
      return Promise.resolve(chatDataUrlToBytes(src));
    }
    return fetch(src).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.arrayBuffer();
    });
  }

  function chatDataUrlToBytes(dataUrl) {
    var m = String(dataUrl).match(/^data:[^;]+;base64,(.+)$/);
    if (!m) throw new Error('bad data url');
    var bin = atob(m[1]);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function chatOpenPhoto(src) {
    if (!src) return;
    var ov = document.getElementById('chat-photo-overlay');
    var img = document.getElementById('chat-photo-img');
    if (!ov || !img) return;
    img.src = src;
    ov.hidden = false;
  }

  function closeChatPhoto() {
    var ov = document.getElementById('chat-photo-overlay');
    var img = document.getElementById('chat-photo-img');
    if (ov) ov.hidden = true;
    if (img) img.removeAttribute('src');
  }

  function autoGrowChat() {
    var input = document.getElementById('chat-admin-input');
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = Math.min(120, input.scrollHeight) + 'px';
  }

  function updateChatSendBtn() {
    var input = document.getElementById('chat-admin-input');
    var btn = document.getElementById('chat-admin-send');
    if (input && btn) btn.disabled = !input.value.trim();
  }

  function pollChat() {
    if (!state.authorized || state.loading || document.hidden) return;
    if (state.chatOrderId) {
      // Realtime отдаёт сообщения мгновенно; polling — только при недоступности Realtime.
      if (!rtActive) {
        chatPollMessages(); // внутри также обновляет список диалогов и badge
      } else {
        refreshChatThreads();
      }
    } else {
      refreshChatThreads();
    }
  }

  /* ---------- bind ---------- */
  function bind() {
    var retryBtn = document.getElementById('gate-retry');
    if (retryBtn) retryBtn.addEventListener('click', function () { boot(); });

    document.getElementById('btn-refresh').addEventListener('click', function () { refresh(false); });

    // Кнопка «Назад» в шапке: возврат по истории разделов / закрытие модалки внутри админки.
    var backBtn = document.getElementById('btn-back');
    if (backBtn) backBtn.addEventListener('click', function () { goBack(); });
    syncBackButton();

    // Отдельная кнопка «Выйти из админки» — закрывает Telegram Mini App.
    var exitBtn = document.getElementById('btn-exit');
    if (exitBtn) exitBtn.addEventListener('click', exitAdmin);

    // Системный «Назад»/жест браузера: держим пользователя в админке.
    // Любой возврат по hash-записи админки лишь переключает раздел (popstate).
    window.addEventListener('popstate', function () {
      var h = hashSection();
      if (h) {
        applySection(h, false);
      } else {
        // Защита от потери hash: восстанавливаем текущий раздел и не уходим в index.html.
        writeHash(state.section, true);
        syncBackButton();
      }
    });
    window.addEventListener('hashchange', function () {
      var h = hashSection();
      if (h) applySection(h, false);
    });

    document.querySelectorAll('.nav-item[data-section]').forEach(function (b) {
      b.addEventListener('click', function () { setSection(b.getAttribute('data-section')); });
    });

    document.getElementById('filters').addEventListener('click', function (e) {
      var b = e.target.closest('[data-filter]'); if (!b) return;
      state.filter = b.getAttribute('data-filter');
      renderOrders();
    });

    document.getElementById('orders-list').addEventListener('click', function (e) {
      var feeBtn = e.target.closest('[data-fee-save]');
      if (feeBtn) { handleFeeSave(feeBtn.getAttribute('data-fee-save')); return; }

      var chatBtn = e.target.closest('[data-chat-order-id]');
      if (chatBtn) { openChatFromOrder(chatBtn.getAttribute('data-chat-order-id')); return; }

      var editBtn = e.target.closest('[data-edit-order]');
      if (editBtn) { openOrderEdit(editBtn.getAttribute('data-edit-order')); return; }

      var copyBtn = e.target.closest('[data-copy-phone]');
      if (copyBtn) {
        var phone = copyBtn.getAttribute('data-copy-phone');
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(phone).then(function () { toast('Телефон скопирован', 'ok'); },
              function () { fallbackCopy(phone); });
          } else {
            fallbackCopy(phone);
          }
        } catch (err) { fallbackCopy(phone); }
        return;
      }

      var inc = e.target.closest('[data-qty-inc]');
      if (inc) { doChangeQty(inc.closest('[data-id]').getAttribute('data-id'), inc.getAttribute('data-qty-inc'), 1); return; }

      var dec = e.target.closest('[data-qty-dec]');
      if (dec) { doChangeQty(dec.closest('[data-id]').getAttribute('data-id'), dec.getAttribute('data-qty-dec'), -1); return; }

      var rm = e.target.closest('[data-item-rm]');
      if (rm) { doRemoveItem(rm.closest('[data-id]').getAttribute('data-id'), rm.getAttribute('data-item-rm')); return; }

      var b = e.target.closest('[data-status]'); if (!b) return;
      handleStatusClick(b.getAttribute('data-order-id'), b.getAttribute('data-status'), b);
    });
    document.getElementById('orders-list').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target && e.target.classList && e.target.classList.contains('fee-input')) {
        e.preventDefault();
        handleFeeSave(e.target.getAttribute('data-fee-order-id'));
      }
    });

    document.getElementById('btn-add-bank').addEventListener('click', function () { openBankModal(null); });
    document.getElementById('bank-modal-close').addEventListener('click', closeBankModal);
    document.getElementById('bank-cancel').addEventListener('click', closeBankModal);
    document.getElementById('bank-save').addEventListener('click', submitBankModal);
    document.getElementById('bank-modal').addEventListener('click', function (e) {
      if (e.target === this) closeBankModal();
    });

    // Order edit modal
    document.getElementById('order-edit-close').addEventListener('click', closeOrderEdit);
    document.getElementById('order-edit-modal').addEventListener('click', function (e) {
      if (e.target === this) closeOrderEdit();
    });
    document.getElementById('oe-dish-search').addEventListener('input', function () {
      state.oeSearch = this.value;
      renderOeDishes();
    });
    document.getElementById('oe-dishes').addEventListener('click', function (e) {
      var b = e.target.closest('[data-oe-add]');
      if (b) oeAddDish(b.getAttribute('data-oe-add'));
    });
    document.getElementById('oe-comment-save').addEventListener('click', oeSaveComment);

    document.getElementById('banks-list').addEventListener('click', function (e) {
      var edit = e.target.closest('[data-bank-edit]');
      var del = e.target.closest('[data-bank-del]');
      var tog = e.target.closest('[data-bank-toggle]');
      if (edit) { openBankModal(Number(edit.getAttribute('data-bank-edit'))); return; }
      if (del) {
        var i = Number(del.getAttribute('data-bank-del'));
        var b = state.banks[i];
        armDelete(del, function () {
          state.banks.splice(i, 1);
          persistBanks();
        });
        return;
      }
      if (tog) {
        var j = Number(tog.getAttribute('data-bank-toggle'));
        state.banks[j].active = tog.checked;
        persistBanks();
        return;
      }
    });

    document.getElementById('cust-search').addEventListener('input', function () {
      state.cust.search = this.value;
      renderCustomers();
    });
    document.getElementById('cust-sort').addEventListener('change', function () {
      state.cust.sort = this.value;
      renderCustomers();
    });
    document.getElementById('cust-reg').addEventListener('change', function () {
      state.cust.reg = this.value;
      renderCustomers();
    });
    document.getElementById('cust-last').addEventListener('change', function () {
      state.cust.last = this.value;
      renderCustomers();
    });
    document.getElementById('cust-filters').addEventListener('click', function (e) {
      var b = e.target.closest('[data-cust-segment]'); if (!b) return;
      state.cust.segment = b.getAttribute('data-cust-segment');
      renderCustomers();
    });
    document.getElementById('customers-list').addEventListener('click', function (e) {
      var tr = e.target.closest('[data-customer-id]'); if (!tr) return;
      openCustomerModal(tr.getAttribute('data-customer-id'));
    });
    document.getElementById('customer-modal-close').addEventListener('click', closeCustomerModal);
    document.getElementById('customer-modal').addEventListener('click', function (e) {
      if (e.target === this) closeCustomerModal();
    });
    document.getElementById('customer-detail').addEventListener('change', function (e) {
      if (e.target && e.target.id === 'cust-consent') handleConsentToggle(e.target.checked);
    });
    document.getElementById('customer-detail').addEventListener('click', function (e) {
      if (e.target && e.target.id === 'cust-discount-save') handleDiscountSave();
    });
    document.getElementById('customer-detail').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target && e.target.id === 'cust-discount') { e.preventDefault(); handleDiscountSave(); }
    });

    // Отзывы: фильтры, карточки и модалка.
    document.getElementById('review-filters').addEventListener('click', function (e) {
      var b = e.target.closest('[data-review-filter]'); if (!b) return;
      state.reviewFilter = b.getAttribute('data-review-filter');
      renderReviews();
    });
    document.getElementById('reviews-list').addEventListener('click', function (e) {
      var action = e.target.closest('[data-review-action]');
      if (action) {
        var card = action.closest('[data-review-id]');
        var rid = card ? card.getAttribute('data-review-id') : null;
        handleReviewAction(rid, action.getAttribute('data-review-action'));
        return;
      }
      var card = e.target.closest('[data-review-id]');
      if (card && !e.target.closest('button')) openReviewModal(card.getAttribute('data-review-id'));
    });
    document.getElementById('review-modal-close').addEventListener('click', closeReviewModal);
    document.getElementById('review-modal').addEventListener('click', function (e) {
      if (e.target === this) closeReviewModal();
    });
    document.getElementById('review-detail').addEventListener('click', function (e) {
      var ap = e.target.closest('#rd-approve');
      var hid = e.target.closest('#rd-hide');
      var save = e.target.closest('#rd-save-reply');
      if (ap && state.review) { setReviewStatus(state.review.id, 'approved'); return; }
      if (hid && state.review) { setReviewStatus(state.review.id, 'hidden'); return; }
      if (save) { saveReviewReply(); return; }
    });

    // Меню / NEW: поиск, фильтр «Новинки», список и модалка настройки.
    document.getElementById('menu-search').addEventListener('input', function () {
      state.menuSearch = this.value;
      renderMenu();
    });
    document.getElementById('menu-filters').addEventListener('click', function (e) {
      var b = e.target.closest('[data-menu-filter]'); if (!b) return;
      state.menuFilter = b.getAttribute('data-menu-filter');
      renderMenu();
    });
    document.getElementById('btn-add-dish').addEventListener('click', function () { openDishEditModal(null); });
    document.getElementById('btn-add-category').addEventListener('click', openCategoryModal);
    document.getElementById('menu-dishes').addEventListener('click', function (e) {
      var card = e.target.closest('[data-dish-id]'); if (!card) return;
      var dishId = card.getAttribute('data-dish-id');
      var edit = e.target.closest('[data-dish-edit]');
      var del = e.target.closest('[data-dish-del]');
      var avail = e.target.closest('[data-dish-avail]');
      if (edit) { openDishEditModal(edit.getAttribute('data-dish-edit')); return; }
      if (del) {
        var delId = del.getAttribute('data-dish-del');
        armDelete(del, function () { deleteDishFromMenu(delId); });
        return;
      }
      if (avail) {
        var availId = avail.getAttribute('data-dish-avail');
        var it = findDish(availId);
        var next = it && it.dish.available !== false ? false : true;
        toggleDishAvailable(availId, next);
        return;
      }
      // Клик по пустому месту карточки — открыть редактирование.
      openDishEditModal(dishId);
    });

    // Модалка добавления/редактирования блюда.
    document.getElementById('dish-edit-close').addEventListener('click', closeDishEditModal);
    document.getElementById('dish-edit-cancel').addEventListener('click', closeDishEditModal);
    document.getElementById('dish-edit-save').addEventListener('click', submitDishEditModal);
    document.getElementById('dish-edit-modal').addEventListener('click', function (e) {
      if (e.target === this) closeDishEditModal();
    });
    document.getElementById('dish-edit-photo-pick').addEventListener('click', function () {
      document.getElementById('dish-edit-photo-input').click();
    });
    document.getElementById('dish-edit-photo-input').addEventListener('change', function () {
      handleDishPhoto(this.files && this.files[0]);
    });
    document.getElementById('dish-edit-photo-remove').addEventListener('click', function (e) {
      e.stopPropagation();
      clearDishPhoto();
    });

    // Модалка добавления категории (включая бар и напитки).
    document.getElementById('category-modal-close').addEventListener('click', closeCategoryModal);
    document.getElementById('category-cancel').addEventListener('click', closeCategoryModal);
    document.getElementById('category-save').addEventListener('click', submitCategoryModal);
    document.getElementById('category-modal').addEventListener('click', function (e) {
      if (e.target === this) closeCategoryModal();
    });
    document.getElementById('dish-new-toggle').addEventListener('change', function () {
      updateUntilPreview();
    });
    document.getElementById('dish-new-from').addEventListener('change', function () {
      updateUntilPreview();
    });
    document.getElementById('dish-new-days').addEventListener('change', function () {
      document.getElementById('dish-new-custom-wrap').hidden = this.value !== 'custom';
      updateUntilPreview();
    });
    document.getElementById('dish-new-custom').addEventListener('input', function () {
      updateUntilPreview();
    });
    // Баннеры: добавление, редактирование, удаление, включение/отключение, фото.
    document.getElementById('btn-add-banner').addEventListener('click', function () { openBannerModal(null); });
    document.getElementById('banner-modal-close').addEventListener('click', closeBannerModal);
    document.getElementById('banner-cancel').addEventListener('click', closeBannerModal);
    document.getElementById('banner-save').addEventListener('click', submitBannerModal);
    document.getElementById('banner-modal').addEventListener('click', function (e) {
      if (e.target === this) closeBannerModal();
    });
    document.getElementById('banner-photo-pick').addEventListener('click', function () {
      document.getElementById('banner-photo').click();
    });
    document.getElementById('banner-photo').addEventListener('change', function () {
      handleBannerPhoto(this.files && this.files[0]);
    });
    document.getElementById('banner-photo-remove').addEventListener('click', function (e) {
      e.stopPropagation();
      clearBannerPhoto();
    });
    document.getElementById('banner-action').addEventListener('change', updateBannerTargetVisibility);
    document.getElementById('banners-list').addEventListener('click', function (e) {
      var edit = e.target.closest('[data-banner-edit]');
      var del = e.target.closest('[data-banner-del]');
      if (edit) { openBannerModal(edit.getAttribute('data-banner-edit')); return; }
      if (del) { deleteBannerConfirm(del, del.getAttribute('data-banner-del')); return; }
    });
    document.getElementById('banners-list').addEventListener('change', function (e) {
      var tog = e.target.closest('[data-banner-toggle]');
      if (tog) toggleBanner(tog.getAttribute('data-banner-toggle'), tog.checked);
    });

    // Витрина десертов: выбор/предпросмотр/публикация/удаление (делегирование на статичной карточке).
    document.getElementById('dsc-card').addEventListener('click', function (e) {
      if (e.target.closest('#dsc-pick')) { document.getElementById('dsc-photo').click(); return; }
      var add = e.target.closest('[data-dsc-add-slot]');
      if (add) { document.getElementById('dsc-photo').click(); return; }
      var rp = e.target.closest('[data-dsc-remove-pending]');
      if (rp) { dscRemovePending(parseInt(rp.getAttribute('data-dsc-remove-pending'), 10)); return; }
      var rpub = e.target.closest('[data-dsc-remove-published]');
      if (rpub) { dscRemovePublished(parseInt(rpub.getAttribute('data-dsc-remove-published'), 10)); return; }
      if (e.target.closest('#dsc-publish')) { submitDscPublish(); return; }
      if (e.target.closest('#dsc-delete')) { submitDscDelete(); return; }
    });
    document.getElementById('dsc-card').addEventListener('change', function (e) {
      if (e.target && e.target.id === 'dsc-photo') handleDscPhoto(e.target.files);
    });

    // Рассылки: добавление, редактирование, удаление, вкл/выкл, тест себе, запуск.
    document.getElementById('btn-add-campaign').addEventListener('click', function () { openCampaignModal(null); });
    document.getElementById('btn-run-campaigns').addEventListener('click', function (e) { runCampaignsFromAdmin('live', e.currentTarget); });
    document.getElementById('btn-campaign-test').addEventListener('click', function () { runCampaignsFromAdmin('test'); });
    document.getElementById('btn-campaign-dryrun').addEventListener('click', function () { runCampaignsFromAdmin('dry_run'); });
    document.getElementById('campaign-modal-close').addEventListener('click', closeCampaignModal);
    document.getElementById('campaign-cancel').addEventListener('click', closeCampaignModal);
    document.getElementById('campaign-save').addEventListener('click', submitCampaignModal);
    document.getElementById('campaign-modal').addEventListener('click', function (e) {
      if (e.target === this) closeCampaignModal();
    });
    document.getElementById('campaign-run-close').addEventListener('click', closeCampaignRunModal);
    document.getElementById('campaign-run-done').addEventListener('click', closeCampaignRunModal);
    document.getElementById('campaign-run-modal').addEventListener('click', function (e) {
      if (e.target === this) closeCampaignRunModal();
    });
    document.getElementById('campaigns-list').addEventListener('click', function (e) {
      var edit = e.target.closest('[data-campaign-edit]');
      var del = e.target.closest('[data-campaign-del]');
      var test = e.target.closest('[data-campaign-test]');
      if (edit) { openCampaignModal(edit.getAttribute('data-campaign-edit')); return; }
      if (del) { deleteCampaignConfirm(del, del.getAttribute('data-campaign-del')); return; }
      if (test) { testCampaignToSelf(test.getAttribute('data-campaign-test')); return; }
    });
    document.getElementById('campaigns-list').addEventListener('change', function (e) {
      var tog = e.target.closest('[data-campaign-toggle]');
      if (tog) toggleCampaign(tog.getAttribute('data-campaign-toggle'), tog.checked);
    });

    // Аналитика: фильтр по датам, быстрые периоды и кнопка расчёта.
    document.getElementById('btn-ana-apply').addEventListener('click', applyAnalytics);
    document.getElementById('ana-from').addEventListener('change', function () {
      state.anaFrom = this.value;
      var b = document.querySelectorAll('[data-ana-range]');
      b.forEach(function (x) { x.classList.remove('active'); });
    });
    document.getElementById('ana-to').addEventListener('change', function () {
      state.anaTo = this.value;
      var b = document.querySelectorAll('[data-ana-range]');
      b.forEach(function (x) { x.classList.remove('active'); });
    });
    document.querySelectorAll('[data-ana-range]').forEach(function (b) {
      b.addEventListener('click', function () {
        document.querySelectorAll('[data-ana-range]').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        var d = b.getAttribute('data-ana-range');
        setAnaRange(d === 'all' ? null : Number(d));
        syncAnaInputs();
        applyAnalytics();
      });
    });

    // Скидки: переключатель глобальной скидки и сохранение процента.
    var discountCard = document.getElementById('discount-card');
    if (discountCard) {
      discountCard.addEventListener('change', function (e) {
        if (e.target && e.target.id === 'discount-toggle') {
          handleGlobalDiscountSave({ enabled: e.target.checked });
        }
      });
      discountCard.addEventListener('click', function (e) {
        if (e.target && e.target.id === 'discount-save') handleGlobalDiscountSave();
      });
      discountCard.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && e.target && e.target.id === 'discount-percent') {
          e.preventDefault();
          handleGlobalDiscountSave();
        }
      });
    }

    // Vanilla Chat: поиск, фильтры, список диалогов.
    var chatSearch = document.getElementById('chat-search');
    if (chatSearch) chatSearch.addEventListener('input', function () {
      state.chatSearch = this.value;
      renderChatThreads();
    });
    var chatFilters = document.getElementById('chat-filters');
    if (chatFilters) chatFilters.addEventListener('click', function (e) {
      var b = e.target.closest('[data-chat-filter]'); if (!b) return;
      state.chatFilter = b.getAttribute('data-chat-filter');
      Array.prototype.forEach.call(chatFilters.querySelectorAll('[data-chat-filter]'), function (x) {
        x.classList.toggle('active', x === b);
      });
      renderChatThreads();
    });
    var chatThreadsEl = document.getElementById('chat-threads');
    if (chatThreadsEl) chatThreadsEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-chat-order-id]'); if (!b) return;
      openChatThread(b.getAttribute('data-chat-order-id'));
    });

    // Vanilla Chat: переписка (отправка, ввод, фото, голосовые).
    var chatAdminInput = document.getElementById('chat-admin-input');
    var chatAdminSend = document.getElementById('chat-admin-send');
    if (chatAdminSend) chatAdminSend.addEventListener('click', chatSendText);
    if (chatAdminInput) {
      chatAdminInput.addEventListener('input', function () { autoGrowChat(); updateChatSendBtn(); });
      chatAdminInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); chatSendText(); }
      });
    }
    var chatAdminAttach = document.getElementById('chat-admin-attach');
    var chatAdminPhoto = document.getElementById('chat-admin-photo');
    if (chatAdminAttach && chatAdminPhoto) {
      chatAdminAttach.addEventListener('click', function () { chatAdminPhoto.click(); });
      chatAdminPhoto.addEventListener('change', function () {
        if (chatAdminPhoto.files && chatAdminPhoto.files[0]) chatHandlePhotoFile(chatAdminPhoto.files[0]);
        chatAdminPhoto.value = '';
      });
    }
    var chatAdminMic = document.getElementById('chat-admin-mic');
    if (chatAdminMic) chatAdminMic.addEventListener('click', function () {
      if (state.mediaRecorder) chatStopRecording(false);
      else chatStartRecording();
    });
    var chatAdminRecCancel = document.getElementById('chat-admin-rec-cancel');
    if (chatAdminRecCancel) chatAdminRecCancel.addEventListener('click', function () { chatStopRecording(true); });

    var chatConvoMessages = document.getElementById('chat-convo-messages');
    if (chatConvoMessages) {
      chatConvoMessages.addEventListener('click', function (e) {
        var retry = e.target.closest('[data-retry]');
        if (retry) { chatRetrySend(retry.getAttribute('data-retry')); return; }
        var ph = e.target.closest('[data-photo]');
        if (ph) { chatOpenPhoto(ph.getAttribute('data-photo')); return; }
        var vc = e.target.closest('[data-voice]');
        if (vc) {
          var src = vc.getAttribute('data-voice');
          if (!src) return;
          if (chatAudio && vc.classList.contains('playing')) chatStopAudio();
          else chatPlayVoice(src, vc);
          return;
        }
      });
      chatConvoMessages.addEventListener('scroll', function () {
        if (chatConvoMessages.scrollTop < 40) loadChatOlder();
      });
    }

    var chatBack = document.getElementById('chat-back');
    if (chatBack) chatBack.addEventListener('click', closeChatThread);
    var chatOpenOrderBtn = document.getElementById('chat-open-order');
    if (chatOpenOrderBtn) chatOpenOrderBtn.addEventListener('click', chatOpenOrder);
    var chatOpenTgBtn = document.getElementById('chat-open-tg');
    if (chatOpenTgBtn) chatOpenTgBtn.addEventListener('click', chatOpenTelegram);
    var chatPhotoOverlay = document.getElementById('chat-photo-overlay');
    if (chatPhotoOverlay) chatPhotoOverlay.addEventListener('click', function (e) {
      if (e.target === chatPhotoOverlay || e.target.closest('#chat-photo-close')) closeChatPhoto();
    });
    var chatPhotoClose = document.getElementById('chat-photo-close');
    if (chatPhotoClose) chatPhotoClose.addEventListener('click', closeChatPhoto);

    // Автообновление заказов раз в 15 секунд (не блокирует интерфейс).
    setInterval(pollOrders, 15000);
    // Список диалогов обновляем раз в 15 секунд; открытый диалог — через Realtime.
    setInterval(pollChat, 15000);
    // Сразу после возврата в приложение обновляем список.
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) { pollOrders(); pollChat(); }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { bind(); boot(); });
  } else {
    bind();
    boot();
  }
})();
