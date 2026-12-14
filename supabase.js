/* Vanilla Cafe Delivery — чтение меню из Supabase (публичный ключ).
   Логика повторяет data.js QR Menu: Supabase → localStorage → seed. */
(function (global) {
    'use strict';

    var SUPABASE_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co';
    var ANON_KEY = 'sb_publishable_lGqRMli0RM9L5kKJe7PmZw_5YxTEjz0';
    var TABLE = 'menu_data';
    var STORAGE_KEY = 'vanilla_delivery_menu_v1';

    // Базовый URL для фотографий. Фото лежат на живом сайте QR Menu.
    // При необходимости меняется только здесь.
    var PHOTO_BASE = 'https://urunoviskandar47-jpg.github.io/vanilla-delivery/photos/';

    var DEFAULT_SEED = global.VANILLA_SEED || { version: 1, columns: [], categories: [] };

    function loadData() {
        try {
            var raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                var d = JSON.parse(raw);
                if (d && d.columns && d.categories) return d;
            }
        } catch (e) { /* игнорируем */ }
        return JSON.parse(JSON.stringify(DEFAULT_SEED));
    }

    function loadRemoteData() {
        if (!global.fetch) return Promise.resolve(null);
        var url = SUPABASE_URL + '/rest/v1/' + TABLE + '?id=eq.1&select=payload';
        return global.fetch(url, {
            headers: { 'apikey': ANON_KEY, 'Authorization': 'Bearer ' + ANON_KEY }
        }).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
        }).then(function (rows) {
            if (Array.isArray(rows) && rows.length && rows[0] && rows[0].payload &&
                rows[0].payload.columns && rows[0].payload.categories &&
                rows[0].payload.categories.length) {
                return rows[0].payload;
            }
            return null;
        }).catch(function () { return null; });
    }

    function loadDataAsync() {
        return loadRemoteData().then(function (remote) {
            if (remote) {
                try { localStorage.setItem(STORAGE_KEY, JSON.stringify(remote)); } catch (e) { }
                return remote;
            }
            return loadData();
        });
    }

    // Ссылка на фото: data:URL и абсолютный http(s) оставляем как есть,
    // путь 'photos/xxx.jpg' превращаем в абсолютный URL живого сайта.
    function photoUrl(ref) {
        if (!ref) return '';
        if (String(ref).indexOf('data:') === 0) return ref;
        if (/^https?:\/\//.test(ref)) return ref;
        return PHOTO_BASE + ref;
    }

    // Подпись Telegram: доступна, когда Mini App открыт внутри Telegram.
    function initData() {
        try {
            if (global.Telegram && global.Telegram.WebApp && global.Telegram.WebApp.initData) {
                return global.Telegram.WebApp.initData;
            }
        } catch (e) { /* ignore */ }
        return '';
    }

    // URL Edge Function create-order (развёрнута в Supabase).
    var FUNCTION_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/create-order';

    // Отправка заказа на сервер (Edge Function create-order).
    function submitOrder(order) {
        if (!global.fetch) return Promise.resolve({ ok: false, error: 'fetch not supported' });

        return global.fetch(FUNCTION_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify({ order: order, initData: initData() })
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return { ok: r.ok && data.ok === true, order_id: data.order_id, error: data.error, http: r.status };
            });
        }).catch(function (err) {
            return { ok: false, error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    // URL Edge Function get-order (чтение статуса заказа).
    var GET_ORDER_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/get-order';

    // Получение реального статуса заказа по его ID (UUID).
    // Подпись initData обязательна: сервер проверяет, что заказ принадлежит пользователю.
    function getOrder(orderId) {
        if (!global.fetch) return Promise.resolve({ ok: false, error: 'fetch not supported' });

        return global.fetch(GET_ORDER_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify({ order_id: orderId, initData: initData() })
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return { ok: r.ok && data.ok === true, order: data.order, error: data.error, http: r.status };
            });
        }).catch(function (err) {
            return { ok: false, error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    // URL Edge Function cancel-order (клиент отменяет СВОЙ новый заказ).
    var CANCEL_ORDER_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/cancel-order';

    // Отмена заказа клиентом (только пока status === 'new').
    function cancelOrder(orderId) {
        if (!global.fetch) return Promise.resolve({ ok: false, error: 'fetch not supported' });

        return global.fetch(CANCEL_ORDER_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify({ order_id: orderId, initData: initData() })
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return { ok: r.ok && data.ok === true, order: data.order || null, error: data.error, http: r.status };
            });
        }).catch(function (err) {
            return { ok: false, order: null, error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    // URL Edge Function edit-order (админ или владелец нового заказа меняет состав/комментарий).
    var EDIT_ORDER_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/edit-order';

    // Редактирование заказа: { action: 'add_item'|'remove_item'|'change_qty'|'change_comment', ... }.
    function editOrder(orderId, payload) {
        if (!global.fetch) return Promise.resolve({ ok: false, error: 'fetch not supported' });

        var body = { initData: initData(), order_id: orderId };
        if (payload && typeof payload === 'object') {
            Object.keys(payload).forEach(function (k) { body[k] = payload[k]; });
        }

        return global.fetch(EDIT_ORDER_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify(body)
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return { ok: r.ok && data.ok === true, total: data.total, comment: data.comment, error: data.error, http: r.status };
            });
        }).catch(function (err) {
            return { ok: false, total: null, comment: null, error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    // URL Edge Function my-orders (список заказов текущего пользователя).
    var MY_ORDERS_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/my-orders';

    // Получение списка заказов ТОЛЬКО текущего пользователя (по подписи initData).
    function myOrders() {
        if (!global.fetch) return Promise.resolve({ ok: false, error: 'fetch not supported' });

        return global.fetch(MY_ORDERS_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify({ initData: initData() })
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return { ok: r.ok && data.ok === true, orders: data.orders || [], error: data.error, http: r.status };
            });
        }).catch(function (err) {
            return { ok: false, orders: [], error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    // URL Edge Function get-banks (список банков для перевода).
    var GET_BANKS_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/get-banks';

    // Получение списка банков для оплаты переводом (только активные).
    function getBanks() {
        if (!global.fetch) return Promise.resolve({ ok: false, error: 'fetch not supported' });

        return global.fetch(GET_BANKS_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify({})
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return { ok: r.ok && data.ok === true, banks: data.banks || [], error: data.error, http: r.status };
            });
        }).catch(function (err) {
            return { ok: false, banks: [], error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    // URL Edge Function get-discount (глобальная скидка, применяется ко всем заказам).
    var GET_DISCOUNT_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/get-discount';

    // Чтение глобальной скидки (enabled + percent). Публичный запрос.
    function getDiscount() {
        if (!global.fetch) return Promise.resolve({ ok: false, error: 'fetch not supported' });

        return global.fetch(GET_DISCOUNT_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify({})
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return { ok: r.ok && data.ok === true, discount: data.discount || null, error: data.error, http: r.status };
            });
        }).catch(function (err) {
            return { ok: false, discount: null, error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    // URL Edge Function get-dessert-showcase (актуальная витрина десертов).
    var GET_DESSERT_SHOWCASE_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/get-dessert-showcase';

    // Чтение витрины десертов { photo_url, updated_at }. Публичный запрос.
    function getDessertShowcase() {
        if (!global.fetch) return Promise.resolve({ ok: false, showcase: null, error: 'fetch not supported' });

        return global.fetch(GET_DESSERT_SHOWCASE_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify({})
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return { ok: r.ok && data.ok === true, showcase: data.showcase || null, error: data.error, http: r.status };
            });
        }).catch(function (err) {
            return { ok: false, showcase: null, error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    // URL Edge Function get-me (профиль текущего пользователя: имя, телефон, согласие).
    var GET_ME_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/get-me';

    // Чтение СВОЕГО профиля клиента (по подписи initData).
    function getMe() {
        if (!global.fetch) return Promise.resolve({ ok: false, error: 'fetch not supported' });

        return global.fetch(GET_ME_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify({ initData: initData() })
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return { ok: r.ok && data.ok === true, customer: data.customer || null, error: data.error, http: r.status };
            });
        }).catch(function (err) {
            return { ok: false, customer: null, error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    // URL Edge Function update-me (обновление СВОЕГО профиля клиента).
    var UPDATE_ME_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/update-me';

    // Обновление СВОИХ данных (имя, телефон, согласие на рассылку) по подписи initData.
    function updateMe(payload) {
        if (!global.fetch) return Promise.resolve({ ok: false, error: 'fetch not supported' });

        var body = { initData: initData() };
        if (payload && typeof payload === 'object') {
            if (typeof payload.name === 'string') body.name = payload.name;
            if (typeof payload.phone === 'string') body.phone = payload.phone;
            if (typeof payload.marketing_consent === 'boolean') body.marketing_consent = payload.marketing_consent;
        }

        return global.fetch(UPDATE_ME_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify(body)
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return { ok: r.ok && data.ok === true, customer: data.customer || null, error: data.error, http: r.status };
            });
        }).catch(function (err) {
            return { ok: false, customer: null, error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    // URL Edge Function list-public-reviews (одобренные отзывы для всех).
    var LIST_PUBLIC_REVIEWS_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/list-public-reviews';

    // Одобренные отзывы (главная + раздел «Отзывы»). Публичный запрос.
    function listPublicReviews() {
        if (!global.fetch) return Promise.resolve({ ok: false, reviews: [], error: 'fetch not supported' });

        return global.fetch(LIST_PUBLIC_REVIEWS_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify({})
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return { ok: r.ok && data.ok === true, reviews: data.reviews || [], error: data.error, http: r.status };
            });
        }).catch(function (err) {
            return { ok: false, reviews: [], error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    // URL Edge Function get-my-reviews (мои отзывы + завершённые заказы с has_review).
    var GET_MY_REVIEWS_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/get-my-reviews';

    // Мои отзывы и завершённые заказы (по подписи initData).
    function getMyReviews() {
        if (!global.fetch) return Promise.resolve({ ok: false, reviews: [], orders: [], error: 'fetch not supported' });

        return global.fetch(GET_MY_REVIEWS_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify({ initData: initData() })
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return { ok: r.ok && data.ok === true, reviews: data.reviews || [], orders: data.orders || [], error: data.error, http: r.status };
            });
        }).catch(function (err) {
            return { ok: false, reviews: [], orders: [], error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    // URL Edge Function create-review (создание отзыва к завершённому заказу).
    var CREATE_REVIEW_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/create-review';

    // Создание отзыва: { order_id, rating, comment, photo }.
    function createReview(payload) {
        if (!global.fetch) return Promise.resolve({ ok: false, error: 'fetch not supported' });

        var body = { initData: initData() };
        if (payload && typeof payload === 'object') {
            if (typeof payload.order_id === 'string') body.order_id = payload.order_id;
            if (typeof payload.rating === 'number') body.rating = payload.rating;
            if (typeof payload.comment === 'string') body.comment = payload.comment;
            if (typeof payload.photo === 'string' && payload.photo) body.photo = payload.photo;
        }

        return global.fetch(CREATE_REVIEW_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify(body)
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return { ok: r.ok && data.ok === true, review: data.review || null, error: data.error, code: data.code, http: r.status };
            });
        }).catch(function (err) {
            return { ok: false, review: null, error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    // URL Edge Function list-banners (активные баннеры для главной).
    var LIST_BANNERS_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/list-banners';

    // Активные баннеры (в окне показа). Публичный запрос.
    function listBanners() {
        if (!global.fetch) return Promise.resolve({ ok: false, banners: [], error: 'fetch not supported' });

        return global.fetch(LIST_BANNERS_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify({})
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return { ok: r.ok && data.ok === true, banners: data.banners || [], error: data.error, http: r.status };
            });
        }).catch(function (err) {
            return { ok: false, banners: [], error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    // URL Edge Function banner-event (показ/нажатие баннера).
    var BANNER_EVENT_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/banner-event';

    // Учёт события баннера: { banner_id, event: 'impression' | 'click' }.
    function bannerEvent(bannerId, event) {
        if (!global.fetch) return Promise.resolve({ ok: false, error: 'fetch not supported' });

        return global.fetch(BANNER_EVENT_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify({ banner_id: bannerId, event: event })
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return { ok: r.ok && data.ok === true, error: data.error, http: r.status };
            });
        }).catch(function (err) {
            return { ok: false, error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    // === Vanilla Chat ===

    var SEND_MESSAGE_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/send-message';

    // Отправка сообщения в чат заказа: { order_id, message_type: 'text'|'photo'|'voice', text?, data_url?, client_token }.
    function sendMessage(payload) {
        if (!global.fetch) return Promise.resolve({ ok: false, error: 'fetch not supported' });

        var body = { initData: initData(), via: 'miniapp' };
        if (payload && typeof payload === 'object') {
            if (typeof payload.order_id === 'string') body.order_id = payload.order_id;
            if (typeof payload.message_type === 'string') body.message_type = payload.message_type;
            if (typeof payload.text === 'string') body.text = payload.text;
            if (typeof payload.data_url === 'string') body.data_url = payload.data_url;
            if (typeof payload.client_token === 'string') body.client_token = payload.client_token;
        }

        return global.fetch(SEND_MESSAGE_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify(body)
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return { ok: r.ok && data.ok === true, message: data.message || null, error: data.error, code: data.code, http: r.status };
            });
        }).catch(function (err) {
            return { ok: false, message: null, error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    var GET_ORDER_MESSAGES_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/get-order-messages';

    // История переписки по заказу: { order_id, before, limit }.
    function getOrderMessages(orderId, opts) {
        if (!global.fetch) return Promise.resolve({ ok: false, error: 'fetch not supported' });

        opts = opts || {};
        var body = { initData: initData() };
        if (orderId) body.order_id = orderId;
        if (typeof opts.before === 'string') body.before = opts.before;
        if (typeof opts.limit === 'number') body.limit = opts.limit;

        return global.fetch(GET_ORDER_MESSAGES_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify(body)
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return {
                    ok: r.ok && data.ok === true,
                    order: data.order || null,
                    messages: data.messages || [],
                    has_more: data.has_more === true,
                    error: data.error,
                    http: r.status
                };
            });
        }).catch(function (err) {
            return { ok: false, order: null, messages: [], has_more: false, error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    var MARK_MESSAGES_READ_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/mark-messages-read';

    // Отметить входящие сообщения клиента прочитанными (только админ). Для клиента — no-op на сервере.
    function markMessagesRead(orderId) {
        if (!global.fetch) return Promise.resolve({ ok: false, error: 'fetch not supported' });

        return global.fetch(MARK_MESSAGES_READ_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify({ order_id: orderId, initData: initData() })
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return { ok: r.ok && data.ok === true, marked: data.marked || 0, error: data.error, http: r.status };
            });
        }).catch(function (err) {
            return { ok: false, marked: 0, error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    var CHAT_TOKEN_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co/functions/v1/chat-token';

    // Короткоживущий Supabase JWT для подписки Realtime (безопасное чтение под RLS).
    function chatToken(payload) {
        if (!global.fetch) return Promise.resolve({ ok: false, error: 'fetch not supported' });

        var body = { initData: initData() };
        if (payload && typeof payload === 'object') {
            if (typeof payload.order_id === 'string') body.order_id = payload.order_id;
        }

        return global.fetch(CHAT_TOKEN_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': ANON_KEY,
                'Authorization': 'Bearer ' + ANON_KEY
            },
            body: JSON.stringify(body)
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (data) {
                return { ok: r.ok && data.ok === true, token: data.token || '', error: data.error, http: r.status };
            });
        }).catch(function (err) {
            return { ok: false, token: '', error: (err && err.message) ? err.message : 'network error', http: 0 };
        });
    }

    global.VANILLA_DELIVERY = {
        loadDataAsync: loadDataAsync,
        loadCachedData: loadData,
        loadRemoteData: loadRemoteData,
        photoUrl: photoUrl,
        submitOrder: submitOrder,
        getOrder: getOrder,
        cancelOrder: cancelOrder,
        editOrder: editOrder,
        myOrders: myOrders,
        getBanks: getBanks,
        getDiscount: getDiscount,
        getDessertShowcase: getDessertShowcase,
        getMe: getMe,
        updateMe: updateMe,
        listPublicReviews: listPublicReviews,
        getMyReviews: getMyReviews,
        createReview: createReview,
        listBanners: listBanners,
        bannerEvent: bannerEvent,
        sendMessage: sendMessage,
        getOrderMessages: getOrderMessages,
        markMessagesRead: markMessagesRead,
        chatToken: chatToken
    };
})(window);
