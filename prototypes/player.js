(() => {
    const stage = document.querySelector('.prototype-stage');
    const devices = [...stage.querySelectorAll('.prototype')];
    const hero = document.getElementById('heroConsole');
    let active = null;
    let pendingLoad = null;
    let returnY = 0;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

    // Keep the game viewport stable while the shell moves and resizes.
    function fit() {
        if (!active) return;
        const screen = active.querySelector('.hc-screen');
        const landscape = screen.classList.contains('is-landscape');
        const width = landscape ? 640 : 360;
        const height = landscape ? 360 : 640;
        const scale = Math.min(screen.clientWidth / width, screen.clientHeight / height);
        screen.style.setProperty('--hc-scale', scale);
        screen.style.setProperty('--hc-dx', (screen.clientWidth - width * scale) / 2 + 'px');
        screen.style.setProperty('--hc-dy', (screen.clientHeight - height * scale) / 2 + 'px');
    }

    function center() {
        if (!active || active.classList.contains('is-expanded')) return;
        const nav = document.querySelector('nav').offsetHeight;
        const box = stage.getBoundingClientRect();
        const top = window.scrollY + box.top + box.height / 2 - (innerHeight + nav) / 2;
        window.scrollTo({ top, behavior: 'instant' });
    }

    function exit(restoreFocus = true) {
        if (!active) return;
        clearTimeout(pendingLoad);
        const device = active;
        active = null;
        if (document.fullscreenElement === device) document.exitFullscreen();
        device.querySelector('iframe')?.remove();
        device.querySelector('.hc-screen').classList.remove('is-loading', 'is-playing', 'is-landscape');
        device.querySelectorAll('.hc-tool').forEach(button => button.classList.remove('is-on'));
        device.querySelector('[data-action="turn"]').setAttribute('aria-label', 'Switch to landscape');
        device.querySelector('[data-action="full"]').setAttribute('aria-label', 'Fullscreen');
        const poster = device.querySelector('.hc-poster');
        poster.hidden = false;
        stage.classList.remove('is-landscape');
        devices.forEach(item => item.classList.remove('is-active', 'is-docked', 'is-expanded'));
        if (restoreFocus) {
            poster.focus({ preventScroll: true });
            window.scrollTo({ top: returnY, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
        }
    }

    function onKey(event) {
        if (event.key !== 'Escape' || !active || document.fullscreenElement) return;
        if (active.classList.contains('is-expanded')) expand(false);
        else exit();
    }

    function play(device) {
        if (device === active) return;
        if (!active) returnY = window.scrollY;
        exit(false);
        document.dispatchEvent(new Event('prototype-start'));
        active = device;
        const screen = device.querySelector('.hc-screen');
        const poster = device.querySelector('.hc-poster');
        const turn = device.querySelector('[data-action="turn"]');
        const full = device.querySelector('[data-action="full"]');
        turn.disabled = full.disabled = true;
        screen.classList.add('is-loading');
        for (const item of devices) {
            item.classList.toggle('is-active', item === device);
            item.classList.toggle('is-docked', item !== device);
        }
        device.querySelector('[data-action="exit"]').focus({ preventScroll: true });
        stage.scrollIntoView({ block: 'center', behavior: reducedMotion.matches ? 'instant' : 'smooth' });

        // Parse just one build, after the motion, so Cocos startup cannot stall it.
        const delay = reducedMotion.matches ? 0 : 550;
        pendingLoad = setTimeout(() => {
            center();
            const frame = document.createElement('iframe');
            frame.title = device.querySelector('h3').textContent;
            frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
            frame.setAttribute('scrolling', 'no');
            frame.addEventListener('load', () => {
                if (!frame.isConnected) return;
                const localFile = location.protocol === 'file:';
                const game = frame.contentWindow;
                if (!localFile) game.addEventListener('keydown', onKey, true);

                // Cocos starts asynchronously after the document load event.
                const deadline = performance.now() + 12000;
                function reveal() {
                    if (!frame.isConnected) return;
                    if (!localFile && performance.now() < deadline) {
                        const director = game.cc?.director;
                        if (!director?.getScene() || director.getTotalFrames() < 3) {
                            requestAnimationFrame(reveal);
                            return;
                        }
                    }
                    screen.classList.replace('is-loading', 'is-playing');
                    poster.hidden = true;
                    turn.disabled = full.disabled = false;
                    fit();
                    center();
                }
                reveal();
            }, { once: true });
            frame.src = device.dataset.build;
            screen.append(frame);
            fit();
        }, delay);
    }

    function expand(on) {
        if (!active) return;
        active.classList.toggle('is-expanded', on);
        const full = active.querySelector('[data-action="full"]');
        full.classList.toggle('is-on', on);
        full.setAttribute('aria-label', on ? 'Exit fullscreen' : 'Fullscreen');
        fit();
        if (!on) center();
    }

    async function fullscreen() {
        const device = active;
        if (document.fullscreenElement === device) {
            await document.exitFullscreen();
        } else if (device.classList.contains('is-expanded')) {
            expand(false);
        } else {
            try {
                await device.requestFullscreen();
            } catch {
                // In browsers without element fullscreen, fill the viewport in-page.
                if (device === active) expand(true);
            }
        }
    }

    function turn() {
        const landscape = stage.classList.toggle('is-landscape');
        active.querySelector('.hc-screen').classList.toggle('is-landscape', landscape);
        const key = active.querySelector('[data-action="turn"]');
        key.classList.toggle('is-on', landscape);
        key.setAttribute('aria-label', landscape ? 'Switch to portrait' : 'Switch to landscape');
        fit();
        center();
    }

    const observer = new ResizeObserver(fit);
    for (const device of devices) {
        const poster = device.querySelector('.hc-poster');
        const cover = poster.querySelector('img');
        poster.style.setProperty('--art', `url("${cover.src}")`);
        poster.append(hero.querySelector('.hc-play').cloneNode(true));
        poster.addEventListener('click', () => play(device));
        const controls = device.querySelector('.hc-controls');
        for (const [id, action, handle] of [
            ['hcRotate', 'turn', turn],
            ['hcFull', 'full', fullscreen],
            ['hcExit', 'exit', () => exit()]
        ]) {
            const button = document.getElementById(id).cloneNode(true);
            button.removeAttribute('id');
            button.dataset.action = action;
            button.addEventListener('click', handle);
            controls.append(button);
        }
        observer.observe(device.querySelector('.hc-screen'));
        device.addEventListener('transitionend', event => {
            if (device === active && event.target === device && event.propertyName === 'width') center();
        });
    }
    document.addEventListener('fullscreenchange', () => {
        if (active) expand(document.fullscreenElement === active);
    });
    document.addEventListener('keydown', onKey);
    document.addEventListener('hero-start', () => exit(false));
    // A scroll to another section stops the build, including any audio.
    const visibility = new IntersectionObserver(([entry]) => {
        if (active && !entry.isIntersecting && !active.classList.contains('is-expanded')) exit(false);
    }, { rootMargin: '100px 0px' });
    visibility.observe(stage);
    window.addEventListener('resize', center);
})();
