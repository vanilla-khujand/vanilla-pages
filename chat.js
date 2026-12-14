/* Vanilla Chat — клиентский мессенджер по заказу (Mini App).
   Логика изолирована: window.VANILLA_CHAT = { open, close }.
   Навигация и кнопки остаются в app.js. */
(function (global) {
    'use strict';

    var API = global.VANILLA_DELIVERY;
    if (!API) return;

    var SUPABASE_URL = 'https://zdmhbgysfnoexejxrnhx.supabase.co';
    var ANON_KEY = 'sb_publishable_lGqRMli0RM9L5kKJe7PmZw_5YxTEjz0';
    var POLL_MS = 3000;
    var LIMIT = 50;

    var PHOTO_MIMES = { 'image/jpeg': 1, 'image/png': 1, 'image/webp': 1 };
    var PHOTO_MAX = 5 * 1024 * 1024;
    var VOICE_MAX = 8 * 1024 * 1024;

    var orderId = '';
    var orderInfo = null;
    var server = {};   // id -> message
    var pending = {};  // client_token -> message
    var hasMore = false;
    var fetching = false;
    var pollTimer = null;
    var rtClient = null;
    var rtChannel = null;
    var rtConnecting = false;
    var rtActive = false;
    var rtRetryTimer = null;
    var rtEpoch = 0;

    var currentAudio = null;
    var mediaRecorder = null;
    var opusRecorder = null;
    var recChunks = [];
    var opusChunks = [];
    var recStart = 0;
    var recTimer = null;
    var recMime = '';
    var recStream = null;
    var recPending = 0;
    var recAborted = false;
    var nativeBlob = null;
    var opusBlob = null;
    var audioCtx = null;
    var opusLoadPromise = null;
    var opusRecorderReady = false;
    var oggDecoderPromise = null;

    function $(id) { return document.getElementById(id); }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
        });
    }

    function pad2(n) { return String(n).length < 2 ? '0' + n : String(n); }

    function fmtTime(iso) {
        if (!iso) return '';
        var d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }

    function fmtClock(sec) {
        sec = Math.max(0, Math.round(Number(sec) || 0));
        var m = Math.floor(sec / 60);
        var s = sec % 60;
        return m + ':' + pad2(s);
    }

    function genToken() {
        try {
            if (global.crypto && typeof global.crypto.randomUUID === 'function') return global.crypto.randomUUID();
        } catch (e) { }
        return 'ct_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
    }

    function resetState() {
        server = {};
        pending = {};
        hasMore = false;
        orderInfo = null;
        stopPolling();
        closeRealtime();
        stopRecording(true);
        stopAudio();
    }

    function setOrderInfo(info) {
        orderInfo = info;
        var title = 'Заказ';
        if (info && info.short_id) title = 'Заказ № ' + info.short_id;
        var t = $('chat-title');
        if (t) t.textContent = title;
        var s = $('chat-status');
        if (s) {
            var status = (info && info.status) ? info.status : '';
            if (!status) { s.textContent = '—'; s.removeAttribute('data-status'); }
            else {
                s.textContent = statusLabel(status);
                s.setAttribute('data-status', status);
            }
        }
    }

    function statusLabel(s) {
        var map = {
            'new': 'Новый', 'accepted': 'Принят', 'cooking': 'Готовится',
            'ready': 'Готов', 'delivering': 'Доставляется', 'done': 'Выполнен',
            'canceled': 'Отменён'
        };
        return map[s] || String(s || '—');
    }

    function sortedMessages() {
        var arr = [];
        Object.keys(server).forEach(function (k) { arr.push(server[k]); });
        Object.keys(pending).forEach(function (k) { arr.push(pending[k]); });
        arr.sort(function (a, b) {
            var ta = a.created_at ? new Date(a.created_at).getTime() : 0;
            var tb = b.created_at ? new Date(b.created_at).getTime() : 0;
            if (isNaN(ta)) ta = 0;
            if (isNaN(tb)) tb = 0;
            return ta - tb;
        });
        return arr;
    }

    function oldestServerTime() {
        var min = null;
        Object.keys(server).forEach(function (k) {
            var t = server[k].created_at;
            if (!t) return;
            if (min === null || t < min) min = t;
        });
        return min;
    }

    function messageHtml(m) {
        var cls = m.sender_type === 'customer' ? 'customer' : 'staff';
        var time = fmtTime(m.created_at);
        var body = '';
        var src = m.signed_url || m.local_data_url || '';

        if (m.message_type === 'photo') {
            body = '<a class="msg-media" data-photo="' + esc(src) + '"><img src="' + esc(src) + '" alt="Фото" loading="lazy"></a>';
        } else if (m.message_type === 'voice') {
            var dur = m.duration ? fmtClock(m.duration) : 'Голосовое';
            var hint = src ? 'Прослушать' : 'Загрузка…';
            body =
                '<div class="msg-voice" data-voice="' + esc(src) + '">' +
                    '<span class="vw-play"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>' +
                    '<span class="vw-meta"><span class="vw-dur">' + esc(dur) + '</span><span class="vw-hint">' + esc(hint) + '</span></span>' +
                '</div>';
        } else {
            body = '<div class="msg-bubble">' + esc(m.text || '') + '</div>';
        }

        var stateHtml = '';
        if (m.state === 'error') {
            stateHtml = '<button class="msg-state error" type="button" data-retry="' + esc(m.client_token || '') + '">Не отправлено · нажмите</button>';
        } else if (m.state === 'pending') {
            stateHtml = '<span class="msg-state pending">Отправка…</span>';
        } else if (m.sender_type === 'customer') {
            var read = m.read_at ? 'read' : '';
            stateHtml = '<span class="msg-state ' + read + '">' + (read ? 'Прочитано' : 'Отправлено') + '</span>';
        }

        return '<div class="msg ' + cls + '" data-key="' + esc(m.id || ('token:' + m.client_token) || '') + '">' +
            body +
            '<div class="msg-meta"><span>' + esc(time) + '</span>' + stateHtml + '</div>' +
        '</div>';
    }

    function render(stick) {
        var list = $('chat-messages');
        if (!list) return;
        if (typeof stick === 'undefined') stick = true;
        var shouldStick = stick && (list.scrollTop + list.clientHeight >= list.scrollHeight - 60);
        var arr = sortedMessages();
        var html = '';
        if (!arr.length) {
            html = '<div class="chat-empty"><b>Здесь пока тихо</b>Напишите администратору — мы поможем с заказом.</div>';
        } else {
            arr.forEach(function (m) { html += messageHtml(m); });
        }
        list.innerHTML = html;
        if (shouldStick || !arr.length) list.scrollTop = list.scrollHeight;
    }

    function addServerMessage(m) {
        if (!m) return;
        if (m.client_token && pending[m.client_token]) delete pending[m.client_token];
        if (m.id) {
            server[m.id] = m;
        } else if (m.client_token) {
            // Не должно происходить для серверных строк, но защита от дублей.
            var key = 'token:' + m.client_token;
            if (!server[key]) server[key] = m;
        }
    }

    function reconcileSend(token, res) {
        var p = pending[token];
        if (!res || !res.ok) {
            if (p) { p.state = 'error'; }
            render();
            return;
        }
        // Успех или идемпотентный повтор: убираем pending.
        if (p) {
            var localData = p.local_data_url;
            var dur = p.duration;
            delete pending[token];
            if (res.message) {
                res.message.client_token = token;
                if (localData) res.message.local_data_url = localData;
                if (dur) res.message.duration = dur;
                addServerMessage(res.message);
            }
        }
        render();
        // Если сервер вернул duplicate без тела — подтянем историю.
        if (res.duplicate) fetchLatest();
    }

    function hideLoading() {
        var loading = $('chat-loading');
        if (loading) loading.hidden = true;
    }

    function fetchLatest() {
        if (!orderId || fetching) return; // защита от наложения повторных запросов
        fetching = true;
        API.getOrderMessages(orderId, { limit: LIMIT }).then(function (res) {
            fetching = false;
            hideLoading();
            if (!res.ok) {
                if (res.http === 401 || res.http === 403) {
                    var list = $('chat-messages');
                    if (list && !sortedMessages().length) {
                        list.innerHTML = '<div class="chat-empty"><b>Переписка недоступна</b>Проверьте, что заказ принадлежит вам.</div>';
                    }
                }
                return;
            }
            if (res.order) setOrderInfo(res.order);
            var changed = false;
            (res.messages || []).forEach(function (m) {
                var hadPending = m.client_token && pending[m.client_token];
                var hadServer = m.id && server[m.id];
                if (hadPending) { delete pending[m.client_token]; changed = true; }
                if (m.id && !hadServer) { server[m.id] = m; changed = true; }
                else if (m.id && hadServer) { server[m.id] = m; }
            });
            hasMore = res.has_more === true;
            render(changed || !res.messages || !res.messages.length ? undefined : false);
        }).catch(function () {
            fetching = false;
            hideLoading();
            // офлайн — молча ждём следующий тик
        });
    }

    function loadEarlier() {
        if (!orderId || !hasMore) return;
        var before = oldestServerTime();
        if (!before) return;
        var list = $('chat-messages');
        var prevH = list ? list.scrollHeight : 0;
        API.getOrderMessages(orderId, { limit: LIMIT, before: before }).then(function (res) {
            if (!res.ok) return;
            (res.messages || []).forEach(function (m) {
                if (m.id && !server[m.id]) server[m.id] = m;
                if (m.client_token && pending[m.client_token]) delete pending[m.client_token];
            });
            hasMore = res.has_more === true;
            render(false);
            if (list) {
                requestAnimationFrame(function () {
                    list.scrollTop = list.scrollHeight - prevH;
                });
            }
        }).catch(function () { });
    }

    function startPolling() {
        if (pollTimer) return;
        pollTimer = setInterval(fetchLatest, POLL_MS);
    }

    function stopPolling() {
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    }

    function clearRealtimeRetry() {
        if (rtRetryTimer) { clearTimeout(rtRetryTimer); rtRetryTimer = null; }
    }

    function scheduleRealtimeRetry() {
        clearRealtimeRetry();
        if (!orderId) return;
        rtRetryTimer = setTimeout(function () {
            rtRetryTimer = null;
            if (orderId && !rtActive && !rtConnecting) connectRealtime();
        }, 15000);
    }

    function loadSupabaseJs() {
        if (!global.__vanillaSupabaseJs) {
            global.__vanillaSupabaseJs = import('https://esm.sh/@supabase/supabase-js@2.45.0')
                .then(function (mod) { return mod; })
                .catch(function () {
                    global.__vanillaSupabaseJs = null;
                    throw new Error('supabase-js load failed');
                });
        }
        return global.__vanillaSupabaseJs;
    }

    function getCreateClient(mod) {
        if (!mod) return null;
        if (typeof mod.createClient === 'function') return mod.createClient;
        if (mod.default && typeof mod.default.createClient === 'function') return mod.default.createClient;
        return null;
    }

    function onRtChange(payload) {
        if (!payload || !payload.table) return;
        var event = payload.event;
        var row = payload.new || payload.old;
        if (!row || !row.order_id || String(row.order_id) !== String(orderId)) return;

        if (event === 'DELETE') {
            if (row.id && server[row.id]) { delete server[row.id]; render(); }
            return;
        }

        // INSERT / UPDATE
        if (row.client_token && pending[row.client_token]) delete pending[row.client_token];

        if (row.message_type === 'text') {
            if (row.id) server[row.id] = row;
            render();
        } else {
            // photo/voice: подписанный URL отдаёт только сервер — подтягиваем историю.
            fetchLatest();
        }
    }

    function connectRealtime() {
        if (!orderId) return;
        if (rtConnecting || rtActive) return;

        rtConnecting = true;
        clearRealtimeRetry();
        closeRealtimeChannel();

        var epoch = ++rtEpoch;
        var wanted = orderId;

        API.chatToken({ order_id: wanted }).then(function (res) {
            if (epoch !== rtEpoch) return;
            if (!res || !res.ok || !res.token) {
                rtConnecting = false;
                startPolling();
                scheduleRealtimeRetry();
                return;
            }
            var token = res.token;
            loadSupabaseJs().then(function (mod) {
                if (epoch !== rtEpoch) return;
                var createClient = getCreateClient(mod);
                if (!createClient) {
                    rtConnecting = false;
                    startPolling();
                    scheduleRealtimeRetry();
                    return;
                }
                if (!rtClient) {
                    rtClient = createClient(SUPABASE_URL, ANON_KEY, {
                        auth: { persistSession: false, autoRefreshToken: false }
                    });
                }
                try { rtClient.realtime.setAuth(token); } catch (e) { }

                var channel = rtClient.channel('order-messages-' + wanted);
                rtChannel = channel;
                channel
                    .on('postgres_changes', {
                        event: '*',
                        schema: 'public',
                        table: 'order_messages',
                        filter: 'order_id=eq.' + wanted
                    }, onRtChange)
                    .subscribe(function (status) {
                        if (epoch !== rtEpoch) return;
                        if (status === 'SUBSCRIBED') {
                            rtActive = true;
                            rtConnecting = false;
                            stopPolling();
                        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
                            rtActive = false;
                            rtConnecting = false;
                            startPolling();
                            scheduleRealtimeRetry();
                        }
                    });
            }).catch(function () {
                if (epoch !== rtEpoch) return;
                rtConnecting = false;
                startPolling();
                scheduleRealtimeRetry();
            });
        }).catch(function () {
            if (epoch !== rtEpoch) return;
            rtConnecting = false;
            startPolling();
            scheduleRealtimeRetry();
        });
    }

    function closeRealtimeChannel() {
        rtActive = false;
        if (rtChannel) {
            try { if (rtClient) rtClient.removeChannel(rtChannel); } catch (e) { }
            rtChannel = null;
        }
    }

    function closeRealtime() {
        rtEpoch++;
        clearRealtimeRetry();
        rtConnecting = false;
        closeRealtimeChannel();
    }

    /* ---------- Отправка ---------- */

    function sendText() {
        var input = $('chat-input');
        if (!input) return;
        var text = input.value.replace(/\s+$/, '');
        if (!text.trim()) return;
        input.value = '';
        autoGrow();
        var token = genToken();
        pending[token] = {
            client_token: token, sender_type: 'customer', message_type: 'text',
            text: text.trim(), created_at: new Date().toISOString(), state: 'pending'
        };
        render();
        API.sendMessage({ order_id: orderId, message_type: 'text', text: text.trim(), client_token: token })
            .then(function (res) { reconcileSend(token, res); });
    }

    function retrySend(token) {
        var p = pending[token];
        if (!p) return;
        p.state = 'pending';
        render();
        var payload = { order_id: orderId, message_type: p.message_type, client_token: token };
        if (p.message_type === 'text') payload.text = p.text;
        else payload.data_url = p.local_data_url;
        API.sendMessage(payload).then(function (res) { reconcileSend(token, res); });
    }

    function handlePhotoFile(file) {
        if (!file) return;
        var type = (file.type || '').toLowerCase();
        if (!PHOTO_MIMES[type]) {
            alert('Фото: только JPG, PNG или WebP.');
            return;
        }
        if (file.size > PHOTO_MAX) {
            alert('Фото не должно превышать 5 МБ.');
            return;
        }
        blobToDataURL(file).then(function (dataUrl) {
            var token = genToken();
            pending[token] = {
                client_token: token, sender_type: 'customer', message_type: 'photo',
                local_data_url: dataUrl, created_at: new Date().toISOString(), state: 'pending'
            };
            render();
            API.sendMessage({ order_id: orderId, message_type: 'photo', data_url: dataUrl, client_token: token })
                .then(function (res) { reconcileSend(token, res); });
        });
    }

    function blobToDataURL(blob) {
        return new Promise(function (resolve, reject) {
            var r = new FileReader();
            r.onload = function () { resolve(String(r.result || '')); };
            r.onerror = function () { reject(r.error); };
            r.readAsDataURL(blob);
        });
    }

    function pickVoiceMime() {
        if (!global.MediaRecorder) return '';
        var candidates = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg'];
        for (var i = 0; i < candidates.length; i++) {
            try { if (MediaRecorder.isTypeSupported(candidates[i])) return candidates[i]; } catch (e) { }
        }
        return '';
    }

    function loadOpusMediaRecorder() {
        if (opusLoadPromise) return opusLoadPromise;
        opusLoadPromise = new Promise(function (resolve) {
            var settled = false;
            function finish(ok) {
                if (settled) return;
                settled = true;
                opusRecorderReady = ok;
                resolve(ok);
            }
            if (global.OpusMediaRecorder && typeof global.OpusMediaRecorder.encoderWorker === 'function') {
                finish(true);
                return;
            }
            var timer = setTimeout(function () { finish(false); }, 8000);
            function loadScript(src) {
                return new Promise(function (res) {
                    var s = document.createElement('script');
                    s.src = src;
                    s.async = true;
                    s.onload = function () { res(true); };
                    s.onerror = function () { res(false); };
                    document.head.appendChild(s);
                });
            }
            loadScript('https://cdn.jsdelivr.net/npm/opus-media-recorder@0.8.0/OpusMediaRecorder.umd.js').then(function (ok1) {
                if (!ok1) { clearTimeout(timer); finish(false); return; }
                return loadScript('https://cdn.jsdelivr.net/npm/opus-media-recorder@0.8.0/encoderWorker.umd.js');
            }).then(function (ok2) {
                clearTimeout(timer);
                finish(ok2 === true && !!global.OpusMediaRecorder && typeof global.OpusMediaRecorder.encoderWorker === 'function');
            });
        });
        return opusLoadPromise;
    }

    function opusWorkerOptions() {
        return {
            OggOpusEncoderWasmPath: 'https://cdn.jsdelivr.net/npm/opus-media-recorder@0.8.0/OggOpusEncoder.wasm',
            WebMOpusEncoderWasmPath: 'https://cdn.jsdelivr.net/npm/opus-media-recorder@0.8.0/WebMOpusEncoder.wasm'
        };
    }

    function startRecording() {
        if (mediaRecorder || opusRecorder) return;
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !global.MediaRecorder) {
            alert('Запись голоса не поддерживается этим устройством.');
            return;
        }
        loadOpusMediaRecorder().then(function () {
            navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
                beginRecording(stream);
            }).catch(function () {
                alert('Нет доступа к микрофону.');
            });
        });
    }

    function beginRecording(stream) {
        recStream = stream;
        recAborted = false;
        recPending = 0;
        nativeBlob = null;
        opusBlob = null;
        recChunks = [];
        opusChunks = [];

        // 1) Нативная запись — всегда сохраняем как исходник.
        var mime = pickVoiceMime();
        var opts = {};
        if (mime) opts.mimeType = mime;
        var mr;
        try { mr = new MediaRecorder(stream, opts); } catch (e) { mr = new MediaRecorder(stream); }
        mediaRecorder = mr;
        recMime = mr.mimeType || mime || 'audio/webm';
        var nativeFinished = false;
        function nativeFinish(blob) {
            if (nativeFinished) return;
            nativeFinished = true;
            nativeBlob = blob;
            mediaRecorder = null;
            recPending--;
            maybeFinishRecording();
        }
        mr.ondataavailable = function (e) { if (e.data && e.data.size) recChunks.push(e.data); };
        mr.onstop = function () { nativeFinish(new Blob(recChunks, { type: recMime })); };
        mr.onerror = function () { nativeFinish(new Blob(recChunks, { type: recMime })); };
        recPending++;

        // 2) Параллельный WASM-кодировщик в OGG/OPUS.
        tryStartOpusRecorder(stream);

        try { mr.start(250); } catch (e) { nativeFinish(new Blob(recChunks, { type: recMime })); }
        recStart = Date.now();
        updateRecUI();
    }

    function tryStartOpusRecorder(stream) {
        if (!opusRecorderReady || !global.OpusMediaRecorder) return;
        var rec;
        try {
            rec = new OpusMediaRecorder(stream, { mimeType: 'audio/ogg; codecs=opus' }, opusWorkerOptions());
        } catch (e) { return; }
        opusRecorder = rec;
        opusChunks = [];
        var finished = false;
        function finish(blob) {
            if (finished) return;
            finished = true;
            opusBlob = blob;
            opusRecorder = null;
            recPending--;
            maybeFinishRecording();
        }
        rec.ondataavailable = function (e) { if (e.data && e.data.size) opusChunks.push(e.data); };
        rec.onstop = function () { finish(new Blob(opusChunks, { type: 'audio/ogg' })); };
        rec.onerror = function () { finish(null); };
        try { rec.start(250); } catch (e) { opusRecorder = null; return; }
        recPending++;
    }

    function maybeFinishRecording() {
        if (recAborted) return;
        if (recPending > 0) return;
        var stream = recStream;
        recStream = null;
        if (stream) stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { } });
        onVoiceRecorded(nativeBlob, opusBlob);
    }

    function stopRecording(abort) {
        if (!mediaRecorder && !opusRecorder) { updateRecUI(); return; }
        if (recTimer) { clearInterval(recTimer); recTimer = null; }
        if (abort) {
            recAborted = true;
            if (mediaRecorder) {
                mediaRecorder.ondataavailable = null;
                mediaRecorder.onstop = null;
                mediaRecorder.onerror = null;
                try { if (mediaRecorder.state !== 'inactive') mediaRecorder.stop(); } catch (e) { }
                mediaRecorder = null;
            }
            if (opusRecorder) {
                opusRecorder.ondataavailable = null;
                opusRecorder.onstop = null;
                opusRecorder.onerror = null;
                try { if (opusRecorder.state !== 'inactive') opusRecorder.stop(); } catch (e) { }
                opusRecorder = null;
            }
            recChunks = [];
            opusChunks = [];
            nativeBlob = null;
            opusBlob = null;
            recPending = 0;
            if (recStream) {
                recStream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { } });
                recStream = null;
            }
        } else {
            try { if (opusRecorder && opusRecorder.state !== 'inactive') opusRecorder.stop(); } catch (e) { }
            try { if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop(); } catch (e) { }
        }
        updateRecUI();
    }

    function onVoiceRecorded(originalBlob, oggBlob) {
        var dur = Math.max(1, Math.round((Date.now() - recStart) / 1000));
        recChunks = [];
        opusChunks = [];
        updateRecUI();

        chooseVoiceBlob(originalBlob, oggBlob).then(function (blob) {
            if (!blob || !blob.size) { alert('Не удалось записать голосовое.'); return; }
            if (blob.size > VOICE_MAX) { alert('Голосовое не должно превышать 8 МБ.'); return; }
            blobToDataURL(blob).then(function (dataUrl) {
                var token = genToken();
                pending[token] = {
                    client_token: token, sender_type: 'customer', message_type: 'voice',
                    local_data_url: dataUrl, duration: dur, created_at: new Date().toISOString(), state: 'pending'
                };
                render();
                API.sendMessage({ order_id: orderId, message_type: 'voice', data_url: dataUrl, client_token: token })
                    .then(function (res) { reconcileSend(token, res); });
            });
        });
    }

    function chooseVoiceBlob(originalBlob, oggBlob) {
        if (!oggBlob || !oggBlob.size) return Promise.resolve(originalBlob || oggBlob);
        return blobStartsWithOggS(oggBlob).then(function (ok) {
            if (ok) return oggBlob;
            // OGG невалиден — не теряем исходную запись.
            return originalBlob || oggBlob;
        });
    }

    function blobStartsWithOggS(blob) {
        return new Promise(function (resolve) {
            if (!blob || blob.size < 4) { resolve(false); return; }
            try {
                var reader = new FileReader();
                reader.onload = function () {
                    var arr = new Uint8Array(reader.result);
                    resolve(arr[0] === 0x4F && arr[1] === 0x67 && arr[2] === 0x67 && arr[3] === 0x53); // "OggS"
                };
                reader.onerror = function () { resolve(false); };
                reader.readAsArrayBuffer(blob.slice(0, 4));
            } catch (e) { resolve(false); }
        });
    }

    function updateRecUI() {
        var rec = $('chat-recorder');
        var mic = $('chat-mic');
        var active = !!(mediaRecorder || opusRecorder);
        if (rec) rec.hidden = !active;
        if (mic) mic.classList.toggle('recording', active);
        if (recTimer && !active) { clearInterval(recTimer); recTimer = null; }
        if (active && !recTimer) {
            recTimer = setInterval(function () {
                var t = $('chat-rec-time');
                if (t) t.textContent = fmtClock((Date.now() - recStart) / 1000);
            }, 500);
        }
    }

    /* ---------- Медиа: просмотр / прослушивание ---------- */

    function stopAudio() {
        if (currentAudio) {
            try { if (typeof currentAudio.pause === 'function') currentAudio.pause(); } catch (e) { }
            try { if (typeof currentAudio.stop === 'function') currentAudio.stop(); } catch (e) { }
            currentAudio = null;
        }
        Array.prototype.forEach.call(document.querySelectorAll('.msg-voice.playing'), function (el) {
            el.classList.remove('playing');
        });
    }

    function playVoice(src, el) {
        if (!src) return;
        stopAudio();
        // Создаём/разблокируем AudioContext в рамках пользовательского жеста.
        getAudioContext();
        if (looksLikeOgg(src)) {
            playVoiceWasm(src, el);
        } else {
            playVoiceNative(src, el);
        }
    }

    function playVoiceNative(src, el) {
        var a = new Audio(src);
        currentAudio = a;
        if (el) el.classList.add('playing');
        a.onended = function () { if (el) el.classList.remove('playing'); currentAudio = null; };
        a.onerror = function () { if (el) el.classList.remove('playing'); currentAudio = null; };
        var p = a.play();
        if (p && p.catch) p.catch(function () { if (el) el.classList.remove('playing'); });
    }

    function playVoiceWasm(src, el) {
        if (el) el.classList.add('playing');
        loadOggOpusDecoder().then(function (Decoder) {
            if (!Decoder) { playVoiceNative(src, el); return; }
            return resolveAudioBytes(src).then(function (buf) {
                var decoder = new Decoder();
                return decoder.ready.then(function () {
                    var out = decoder.decode(new Uint8Array(buf));
                    try { decoder.free(); } catch (e) { }
                    return out;
                });
            }).then(function (out) {
                playPcm(out, el);
            }).catch(function () {
                if (el) el.classList.remove('playing');
                playVoiceNative(src, el);
            });
        }).catch(function () {
            if (el) el.classList.remove('playing');
            playVoiceNative(src, el);
        });
    }

    function playPcm(out, el) {
        var ctx = getAudioContext();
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
        node.onended = function () { if (el) el.classList.remove('playing'); currentAudio = null; };
        currentAudio = node;
        node.start();
    }

    function getAudioContext() {
        if (!global.AudioContext && !global.webkitAudioContext) return null;
        if (!audioCtx) {
            var AC = global.AudioContext || global.webkitAudioContext;
            try { audioCtx = new AC(); } catch (e) { return null; }
        }
        if (audioCtx.state === 'suspended') {
            try { audioCtx.resume(); } catch (e) { }
        }
        return audioCtx;
    }

    function loadOggOpusDecoder() {
        if (oggDecoderPromise) return oggDecoderPromise;
        oggDecoderPromise = new Promise(function (resolve) {
            var g = global['ogg-opus-decoder'];
            if (g && typeof g.OggOpusDecoder === 'function') { resolve(g.OggOpusDecoder); return; }
            var settled = false;
            function finish() {
                if (settled) return;
                settled = true;
                var gg = global['ogg-opus-decoder'];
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
        return oggDecoderPromise;
    }

    function looksLikeOgg(src) {
        var s = String(src);
        var path = s.split('?')[0].split('#')[0].toLowerCase();
        return path.indexOf('.ogg') >= 0 || path.indexOf('.oga') >= 0 || path.indexOf('.opus') >= 0 ||
            path.indexOf('data:audio/ogg') === 0 || path.indexOf('data:audio/oga') === 0;
    }

    function resolveAudioBytes(src) {
        if (String(src).indexOf('data:') === 0) {
            return Promise.resolve(dataUrlToBytes(src));
        }
        return fetch(src).then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.arrayBuffer();
        });
    }

    function dataUrlToBytes(dataUrl) {
        var m = String(dataUrl).match(/^data:[^;]+;base64,(.+)$/);
        if (!m) throw new Error('bad data url');
        var bin = atob(m[1]);
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return bytes;
    }

    function openPhoto(src) {
        if (!src) return;
        var ov = document.createElement('div');
        ov.className = 'chat-photo-overlay';
        ov.innerHTML = '<button class="cp-close" type="button" aria-label="Закрыть">✕</button><img src="' + esc(src) + '" alt="Фото">';
        ov.addEventListener('click', function (e) {
            if (e.target === ov || e.target.closest('.cp-close')) ov.remove();
        });
        document.body.appendChild(ov);
    }

    /* ---------- Композер UI ---------- */

    function autoGrow() {
        var input = $('chat-input');
        if (!input) return;
        input.style.height = 'auto';
        input.style.height = Math.min(120, input.scrollHeight) + 'px';
    }

    function updateSendButton() {
        var input = $('chat-input');
        var btn = $('chat-send');
        if (input && btn) btn.disabled = !input.value.trim();
    }

    function bindUI() {
        var send = $('chat-send');
        if (send) send.addEventListener('click', sendText);

        var input = $('chat-input');
        if (input) {
            input.addEventListener('input', function () { autoGrow(); updateSendButton(); });
            input.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendText();
                }
            });
        }

        var attach = $('chat-attach');
        var fileInput = $('chat-photo');
        if (attach && fileInput) {
            attach.addEventListener('click', function () { fileInput.click(); });
            fileInput.addEventListener('change', function () {
                if (fileInput.files && fileInput.files[0]) handlePhotoFile(fileInput.files[0]);
                fileInput.value = '';
            });
        }

        var mic = $('chat-mic');
        if (mic) mic.addEventListener('click', function () {
            if (mediaRecorder) stopRecording(false);
            else startRecording();
        });

        var cancel = $('chat-rec-cancel');
        if (cancel) cancel.addEventListener('click', function () { stopRecording(true); });

        var list = $('chat-messages');
        if (list) {
            list.addEventListener('click', function (e) {
                var retry = e.target.closest('[data-retry]');
                if (retry) { retrySend(retry.getAttribute('data-retry')); return; }
                var ph = e.target.closest('[data-photo]');
                if (ph) { openPhoto(ph.getAttribute('data-photo')); return; }
                var vc = e.target.closest('[data-voice]');
                if (vc) {
                    var src = vc.getAttribute('data-voice');
                    if (!src) return;
                    if (currentAudio && vc.classList.contains('playing')) { stopAudio(); }
                    else playVoice(src, vc);
                    return;
                }
            });
            list.addEventListener('scroll', function () {
                if (list.scrollTop < 40) loadEarlier();
            });
        }

        updateSendButton();
    }

    /* ---------- Public API ---------- */

    function open(id) {
        orderId = id || '';
        resetState();
        setOrderInfo(null);
        document.body.classList.add('chat-open');
        var loading = $('chat-loading');
        if (loading) loading.hidden = false;
        var list = $('chat-messages');
        if (list) list.innerHTML = '';
        render(false);
        fetchLatest();
        connectRealtime();
        // Polling — только резервный механизм, пока Realtime не поднялся.
        startPolling();
        loadOpusMediaRecorder();
        var input = $('chat-input');
        if (input) { input.value = ''; autoGrow(); updateSendButton(); }
    }

    function close() {
        orderId = '';
        resetState();
        document.body.classList.remove('chat-open');
    }

    bindUI();

    global.VANILLA_CHAT = { open: open, close: close };
})(window);
