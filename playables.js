// The home console and the case pages share one list for this tab.
const Playables = (() => {
    // Browser privacy settings can block even reading window.sessionStorage.
    // Keep progress usable in this document when the tab store is unavailable.
    const fallback = new Map();
    const session = {
        getItem(key) {
            if (fallback.has(key)) return fallback.get(key);
            try { return sessionStorage.getItem(key); }
            catch { return null; }
        },
        setItem(key, value) {
            try {
                sessionStorage.setItem(key, value);
                fallback.delete(key);
            } catch {
                fallback.set(key, String(value));
            }
        },
        removeItem(key) {
            try {
                sessionStorage.removeItem(key);
                fallback.delete(key);
            } catch {
                fallback.set(key, null);
            }
        }
    };

    function played() {
        try {
            const saved = JSON.parse(session.getItem('playedGames') || '[]');
            return new Set(saved.filter(id => /^card-game[1-6]$/.test(id)));
        } catch {
            return new Set();
        }
    }

    function record(number) {
        const games = played();
        const id = 'card-game' + number;
        if (games.has(id)) return;
        games.add(id);
        session.setItem('playedGames', JSON.stringify([...games]));
        if (games.size === 1 || games.size === 6) {
            session.setItem('pendingAchievement', games.size);
        }
    }

    // An iframe also fires "load" for error pages. Wait for a game canvas
    // (and for the running scene in the two Cocos builds) before revealing it.
    function load(frame, src, { ready, failed, sceneReady, onKey }) {
        let poll;
        const timeout = setTimeout(fail, sceneReady ? 45000 : 25000);
        function stop() {
            clearTimeout(timeout);
            clearTimeout(poll);
            frame.removeEventListener('load', check);
        }
        function fail() {
            stop();
            if (frame.isConnected) failed();
        }
        function check() {
            clearTimeout(poll);
            if (!frame.isConnected) return stop();
            if (location.protocol !== 'file:') {
                const doc = frame.contentDocument;
                if (!doc || doc.URL === 'about:blank') return;
                if (!doc.querySelector('script, canvas')) return fail();
                const director = frame.contentWindow.cc?.director;
                if (!doc.querySelector('canvas') ||
                    (sceneReady && (!director?.getScene() || director.getTotalFrames() < 3 || !sceneReady(director.getScene())))) {
                    poll = setTimeout(check, 80);
                    return;
                }
                if (onKey) frame.contentWindow.addEventListener('keydown', onKey, true);
            }
            stop();
            ready();
        }
        frame.addEventListener('load', check);
        frame.src = src;
        return stop;
    }

    function openCase(number) {
        const frame = document.getElementById('gameFrame');
        const loader = document.getElementById('loader');
        const label = loader.querySelector('.loader-text');
        const retry = loader.querySelector('button');
        function start() {
            retry.hidden = true;
            loader.querySelector('.spinner').hidden = false;
            label.textContent = 'Loading game…';
            load(frame, 'original_game.html', {
                ready() {
                    loader.classList.add('hidden');
                    record(number);
                },
                failed() {
                    frame.removeAttribute('src');
                    loader.querySelector('.spinner').hidden = true;
                    label.textContent = 'Couldn’t load the game.';
                    retry.hidden = false;
                }
            });
        }
        retry.addEventListener('click', start);
        start();
    }

    // A reflow can move the player several screens before scroll anchoring
    // catches up. Resume offscreen detection only after measuring the new layout.
    function watchPlayer(element, isActive, refit, leave) {
        const margin = 100;
        const viewport = document.documentElement;
        let width = viewport.clientWidth;
        let height = viewport.clientHeight;
        const observer = new IntersectionObserver(entries => {
            if (entries[entries.length - 1].isIntersecting || !isActive()) return;
            // WebKit can deliver the visibility change before the resize event.
            if (width !== viewport.clientWidth) return resize();
            const rect = element.getBoundingClientRect();
            if (rect.bottom < -margin || rect.top > viewport.clientHeight + margin) leave();
        }, { rootMargin: margin + 'px 0px' });
        observer.observe(element);

        let pending;
        function resize() {
            const widthChanged = width !== viewport.clientWidth;
            const oldHeight = height;
            width = viewport.clientWidth;
            height = viewport.clientHeight;
            if (!isActive()) return;
            // Mobile browser bars change height as the reader scrolls. A player
            // already passing under the nav or entering below must not pull them back.
            const top = element.getBoundingClientRect().top;
            const nav = document.querySelector('nav').getBoundingClientRect().bottom;
            const follow = widthChanged || (top >= nav - 1 && top < oldHeight / 2);
            observer.disconnect();
            cancelAnimationFrame(pending);
            element.classList.add('is-refitting');
            refit(follow);
            pending = requestAnimationFrame(() => {
                if (isActive()) refit(follow);
                element.classList.remove('is-refitting');
                observer.observe(element);
            });
        }
        window.addEventListener('resize', resize);
    }

    return { load, openCase, record, played, session, watchPlayer };
})();
