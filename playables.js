// The home console and the case pages share one list for this tab.
const Playables = (() => {
    function played() {
        try {
            const saved = JSON.parse(sessionStorage.getItem('playedGames') || '[]');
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
        sessionStorage.setItem('playedGames', JSON.stringify([...games]));
        if (games.size === 1 || games.size === 6) {
            sessionStorage.setItem('pendingAchievement', games.size);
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

    return { load, openCase, record, played };
})();
