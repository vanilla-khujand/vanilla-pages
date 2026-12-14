/* =========================================================================
   VANILLA DELIVERY — MOTION SYSTEM
   Premium presentation layer: intro, scroll-reveal, micro-interactions.
   No business logic, no Supabase, no cart/order changes.
   ========================================================================= */
(function (global) {
    'use strict';

    var doc = global.document;

    /* ---------- Reduced motion ---------- */
    var reduceMotion = false;
    var mq = (global.matchMedia) ? global.matchMedia('(prefers-reduced-motion: reduce)') : null;

    function readReduceMotion() {
        reduceMotion = !!(mq && mq.matches);
        doc.documentElement.classList.toggle('reduce-motion', reduceMotion);
        return reduceMotion;
    }
    readReduceMotion();
    if (mq) {
        if (mq.addEventListener) mq.addEventListener('change', readReduceMotion);
        else if (mq.addListener) mq.addListener(readReduceMotion);
    }

    /* ---------- Scroll reveal ---------- */
    var io = null;
    var pending = [];
    var observed = new Set();

    var REVEAL_SELECTOR = '.dish-card, .menu-card, .cat-tile, .promo, .info-card, .field, .hero, .block-head';

    function staggerIndex(el) {
        var parent = el.parentNode;
        if (!parent) return 0;
        var sib = parent.children;
        for (var i = 0; i < sib.length; i++) {
            if (sib[i] === el) return i;
        }
        return 0;
    }

    function markReveal(el) {
        if (!el || el.nodeType !== 1 || observed.has(el)) return;
        observed.add(el);
        el.classList.add('reveal');
        el.style.setProperty('--anim-delay', Math.min(staggerIndex(el) * 40, 360) + 'ms');
        if (io) io.observe(el); else pending.push(el);
    }

    function markAll(root) {
        if (!root || !root.querySelectorAll) return;
        var els = root.querySelectorAll(REVEAL_SELECTOR);
        for (var i = 0; i < els.length; i++) markReveal(els[i]);
        if (root.matches && root.matches(REVEAL_SELECTOR)) markReveal(root);
    }

    function startObserver() {
        if (io || reduceMotion) return;
        if (!('IntersectionObserver' in global)) {
            var all = doc.querySelectorAll('.reveal');
            for (var i = 0; i < all.length; i++) all[i].classList.add('is-in');
            return;
        }
        io = new IntersectionObserver(function (entries) {
            for (var i = 0; i < entries.length; i++) {
                var e = entries[i];
                if (e.isIntersecting) {
                    e.target.classList.add('is-in');
                    io.unobserve(e.target);
                    observed.delete(e.target);
                }
            }
        }, { root: null, rootMargin: '0px 0px -6% 0px', threshold: 0.06 });

        var p = pending;
        pending = [];
        for (var j = 0; j < p.length; j++) io.observe(p[j]);
    }

    /* ---------- Watch dynamically rendered cards ---------- */
    var mo = new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
            var added = muts[i].addedNodes;
            for (var a = 0; a < added.length; a++) {
                if (added[a].nodeType === 1) markAll(added[a]);
            }
            var removed = muts[i].removedNodes;
            for (var r = 0; r < removed.length; r++) {
                var rn = removed[r];
                if (rn.nodeType !== 1) continue;
                if (observed.has(rn)) { observed.delete(rn); if (io) io.unobserve(rn); }
                var sub = rn.querySelectorAll('.reveal');
                for (var s = 0; s < sub.length; s++) {
                    if (observed.has(sub[s])) { observed.delete(sub[s]); if (io) io.unobserve(sub[s]); }
                }
            }
        }
        enhanceHero();
    });

    /* ---------- Splash intro (first open) ---------- */
    var SPLASH_HOLD = 620;
    var SPLASH_FADE = 460;

    function runIntro() {
        var splash = doc.getElementById('splash');
        if (reduceMotion || !splash) {
            if (splash) splash.remove();
            return;
        }
        doc.body.classList.add('splash-active');

        function skip() {
            doc.body.classList.remove('splash-active');
            if (splash) splash.classList.add('splash-hide');
            global.setTimeout(function () {
                if (splash && splash.parentNode) splash.parentNode.removeChild(splash);
            }, SPLASH_FADE + 40);
        }
        splash.addEventListener('click', skip, { once: true });

        global.setTimeout(function () {
            doc.body.classList.remove('splash-active');
            if (splash) splash.classList.add('splash-hide');
        }, SPLASH_HOLD);

        global.setTimeout(function () {
            if (splash && splash.parentNode) splash.parentNode.removeChild(splash);
        }, SPLASH_HOLD + SPLASH_FADE + 40);
    }

    /* ---------- Format helpers ---------- */
    function formatPrice(n) {
        n = Number(n) || 0;
        return (Math.round(n * 100) / 100) + ' смн';
    }

    /* ---------- Cart count / total tween ---------- */
    var lastCount = null;
    var lastTotal = null;
    var tweenToken = 0;

    function onCartChange(count, total) {
        var token = ++tweenToken;
        var countEls = [doc.getElementById('cart-count'), doc.getElementById('nav-cart-count')];
        var totalEls = [doc.getElementById('cart-total')];
        var fromCount = (lastCount === null) ? count : lastCount;
        var fromTotal = (lastTotal === null) ? total : lastTotal;
        lastCount = count;
        lastTotal = total;

        bumpCart();

        function setFinal() {
            for (var i = 0; i < countEls.length; i++) if (countEls[i]) countEls[i].textContent = count;
            for (var j = 0; j < totalEls.length; j++) if (totalEls[j]) totalEls[j].textContent = formatPrice(total);
        }

        if (reduceMotion) { setFinal(); return; }
        if (fromCount === count && fromTotal === total) { setFinal(); return; }

        var start = null;
        var dur = 340;
        function step(ts) {
            if (token !== tweenToken) return;
            if (!start) start = ts;
            var p = Math.min((ts - start) / dur, 1);
            var eased = 1 - Math.pow(1 - p, 3);
            var c = Math.round(fromCount + (count - fromCount) * eased);
            var t = Math.round(fromTotal + (total - fromTotal) * eased);
            for (var i = 0; i < countEls.length; i++) if (countEls[i]) countEls[i].textContent = c;
            for (var j = 0; j < totalEls.length; j++) if (totalEls[j]) totalEls[j].textContent = formatPrice(t);
            if (p < 1) global.requestAnimationFrame(step);
            else setFinal();
        }
        global.requestAnimationFrame(step);
    }

    function setCartNow(count, total) {
        tweenToken++;
        lastCount = count;
        lastTotal = total;
        var countEls = [doc.getElementById('cart-count'), doc.getElementById('nav-cart-count')];
        var totalEls = [doc.getElementById('cart-total')];
        for (var i = 0; i < countEls.length; i++) if (countEls[i]) countEls[i].textContent = count;
        for (var j = 0; j < totalEls.length; j++) if (totalEls[j]) totalEls[j].textContent = formatPrice(total);
    }

    function bumpCart() {
        var els = [doc.getElementById('cart-count'), doc.getElementById('nav-cart-count'), doc.getElementById('tb-cart')];
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            if (!el) continue;
            el.classList.remove('bump');
            void el.offsetWidth;
            el.classList.add('bump');
        }
    }

    /* ---------- Fly-to-cart ---------- */
    function flyToCart(trigger) {
        if (reduceMotion) return;
        var root = trigger && trigger.closest ? trigger.closest('.dish-card, .menu-card, #dish-content') : null;
        var img = root ? root.querySelector('img') : null;
        var target = doc.getElementById('tb-cart') || doc.getElementById('cartbar-btn');
        if (!img || !target) return;

        var s = img.getBoundingClientRect();
        var t = target.getBoundingClientRect();
        if (!s.width || !s.height || !t.width) return;

        var size = Math.max(s.width, s.height);
        var sx = s.left + s.width / 2;
        var sy = s.top + s.height / 2;
        var tx = t.left + t.width / 2;
        var ty = t.top + t.height / 2;

        var clone = img.cloneNode(true);
        clone.setAttribute('aria-hidden', 'true');
        clone.style.cssText =
            'position:fixed;z-index:300;left:0;top:0;margin:0;pointer-events:none;' +
            'width:' + size + 'px;height:' + size + 'px;object-fit:cover;border-radius:12px;' +
            'transform:translate(' + (sx - size / 2) + 'px,' + (sy - size / 2) + 'px) scale(1);' +
            'transition:transform .6s cubic-bezier(.22,1,.36,1),opacity .6s ease,border-radius .6s ease;' +
            'will-change:transform,opacity;';
        doc.body.appendChild(clone);
        void clone.offsetWidth;
        clone.style.transform = 'translate(' + (tx - size / 2) + 'px,' + (ty - size / 2) + 'px) scale(0.22)';
        clone.style.opacity = '0.35';
        clone.style.borderRadius = '50%';
        global.setTimeout(function () {
            if (clone.parentNode) clone.parentNode.removeChild(clone);
        }, 620);
    }

    /* ---------- Cart item removal ---------- */
    function animateRemove(row, done) {
        if (reduceMotion || !row) { done(); return; }
        if (row.classList.contains('removing')) return;
        row.style.maxHeight = row.offsetHeight + 'px';
        void row.offsetHeight;
        row.classList.add('removing');
        global.setTimeout(done, 240);
    }

    /* ---------- Sheet close ---------- */
    function closeSheet(overlay, done) {
        if (!overlay) { if (done) done(); return; }
        if (reduceMotion || overlay.classList.contains('closing')) {
            overlay.hidden = true;
            if (done) done();
            return;
        }
        overlay.classList.add('closing');
        global.setTimeout(function () {
            overlay.classList.remove('closing');
            overlay.hidden = true;
            if (done) done();
        }, 300);
    }

    /* ---------- Hero: active slide + gentle auto-advance ---------- */
    var heroTimer = null;
    var heroManualUntil = 0;
    var heroBoundTrack = null;

    function updateHeroActive(track) {
        if (!track) return;
        var idx = Math.round(track.scrollLeft / Math.max(track.clientWidth, 1));
        var slides = track.children;
        for (var i = 0; i < slides.length; i++) {
            slides[i].classList.toggle('is-active', i === idx);
        }
    }

    function bindHero(track) {
        if (!track) return;
        if (heroTimer) { global.clearInterval(heroTimer); heroTimer = null; }
        heroBoundTrack = track;
        if (reduceMotion) { updateHeroActive(track); return; }

        function onScroll() { heroManualUntil = Date.now() + 6000; updateHeroActive(track); }
        function onTouch() { heroManualUntil = Date.now() + 8000; }

        track.addEventListener('scroll', onScroll, { passive: true });
        ['pointerdown', 'touchstart'].forEach(function (ev) {
            track.addEventListener(ev, onTouch, { passive: true });
        });

        updateHeroActive(track);
        heroTimer = global.setInterval(function () {
            if (reduceMotion) return;
            if (Date.now() < heroManualUntil) return;
            var idx = Math.round(track.scrollLeft / Math.max(track.clientWidth, 1));
            var nextIdx = (idx + 1) % Math.max(track.children.length, 1);
            var left = nextIdx * track.clientWidth;
            try { track.scrollTo({ left: left, behavior: 'smooth' }); }
            catch (e) { track.scrollLeft = left; }
        }, 5200);
    }

    function enhanceHero() {
        var track = doc.getElementById('hero-track');
        if (!track) return;
        if (track !== heroBoundTrack) bindHero(track);
        else updateHeroActive(track);
    }

    /* ---------- Global click hooks ---------- */
    function bindMotion() {
        doc.addEventListener('click', function (e) {
            var t = e.target;
            if (t && t.closest) {
                var plus = t.closest('[data-act="plus"]');
                if (plus) flyToCart(plus);
            }
        });
    }

    /* ---------- Init ---------- */
    function init() {
        doc.documentElement.classList.add('anim-ready');
        markAll(doc.body);
        startObserver();
        mo.observe(doc.body, { childList: true, subtree: true });
        bindMotion();
        runIntro();
        enhanceHero();
    }

    global.VANILLA_MOTION = {
        onCartChange: onCartChange,
        setCartNow: setCartNow,
        closeSheet: closeSheet,
        animateRemove: animateRemove,
        bumpCart: bumpCart,
        reduceMotion: function () { return reduceMotion; }
    };

    if (doc.readyState === 'loading') {
        doc.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})(window);
