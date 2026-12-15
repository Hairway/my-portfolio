(() => {
    const stage = document.querySelector('.prototype-stage');
    const devices = [...stage.querySelectorAll('.prototype')];
    const hero = document.getElementById('heroConsole');
    let active = null;
    let motionFrame = null;
    let completeMotion;
    let stopLoading;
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

    function scrollTarget() {
        const nav = document.querySelector('nav').getBoundingClientRect().bottom;
        const box = active.getBoundingClientRect();
        const height = document.documentElement.clientHeight;
        if (box.top >= nav && box.bottom <= height) return window.scrollY;
        return window.scrollY + (box.top + box.bottom - height - nav) / 2;
    }

    function keepVisible() {
        if (!active || motionFrame !== null || active.classList.contains('is-expanded')) return;
        const top = scrollTarget();
        if (top !== window.scrollY) {
            window.scrollTo({ top, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
        }
    }

    function finishMotion() {
        cancelAnimationFrame(motionFrame);
        motionFrame = null;
        completeMotion = null;
        stage.style.removeProperty('height');
        devices.forEach(item => item.style.removeProperty('transform'));
        stage.classList.remove('is-moving');
    }

    function beginMotion() {
        const before = {
            height: stage.getBoundingClientRect().height,
            devices: devices.map(item => item.getBoundingClientRect())
        };
        finishMotion();
        stage.classList.add('is-moving');
        return before;
    }

    // Measure the final layout, including the controls, before the first paint.
    // The stage, both shells and the page then follow the same easing curve.
    function animateLayout(before, targetY, onArrival) {
        const finalHeight = stage.getBoundingClientRect().height;
        const startY = window.scrollY;
        const distance = targetY - startY;
        const moves = devices.map((item, index) => {
            const from = before.devices[index];
            const to = item.getBoundingClientRect();
            return {
                item,
                dx: from.left + from.width / 2 - to.left - to.width / 2,
                sx: from.width / to.width,
                sy: from.height / to.height
            };
        });
        const start = performance.now();
        let lastY = startY;
        let follow = distance !== 0;

        function update(now) {
            const t = reducedMotion.matches ? 1 : Math.min(1, Math.max(0, (now - start) / 520));
            const progress = t * t * (3 - 2 * t);
            const remaining = 1 - progress;
            stage.style.height = (before.height * remaining + finalHeight * progress) + 'px';
            for (const { item, dx, sx, sy } of moves) {
                item.style.transform = `translateX(${dx * remaining}px) scale(${progress + sx * remaining}, ${progress + sy * remaining})`;
            }
            // Yield to a manual scroll instead of pulling the page back on load.
            if (Math.abs(window.scrollY - lastY) > 1) follow = false;
            if (follow) {
                window.scrollTo({ top: startY + distance * progress, behavior: 'instant' });
                lastY = window.scrollY;
            }
            if (t < 1) {
                motionFrame = requestAnimationFrame(update);
            } else {
                finishMotion();
                onArrival?.();
            }
        }
        completeMotion = () => update(start + 520);
        update(start);
    }

    function resetDevice() {
        stopLoading?.();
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
        poster.querySelector('b').textContent = 'Tap to play';
        poster.setAttribute('aria-label', 'Play ' + device.querySelector('h3').textContent);
        stage.classList.remove('is-landscape');
        devices.forEach(item => item.classList.remove('is-active', 'is-docked', 'is-expanded'));
    }

    function exit(restoreFocus = true) {
        if (!active) return;
        if (!restoreFocus) {
            finishMotion();
            resetDevice();
            return;
        }
        const poster = active.querySelector('.hc-poster');
        const before = beginMotion();
        resetDevice();
        poster.focus({ preventScroll: true });
        // The original absolute offset is stale after a viewport change.
        animateLayout(before, returnY ?? (scrollY + stage.getBoundingClientRect().top +
            (stage.offsetHeight - document.documentElement.clientHeight - document.querySelector('nav').offsetHeight) / 2));
    }

    function onKey(event) {
        if (event.key !== 'Escape' || !active || document.fullscreenElement) return;
        if (active.classList.contains('is-expanded')) expand(false);
        else exit();
    }

    function play(device) {
        if (device === active) {
            if (device.querySelector('.hc-screen').classList.contains('is-loading')) return;
            if (device.querySelector('iframe')) return;
        }
        if (!active) returnY = window.scrollY;
        const before = beginMotion();
        if (active) resetDevice();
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
        animateLayout(before, scrollTarget(), () => {
            const frame = document.createElement('iframe');
            frame.title = device.querySelector('h3').textContent;
            frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
            frame.setAttribute('scrolling', 'no');
            screen.append(frame);
            stopLoading = Playables.load(frame, device.dataset.build, {
                // Hero Wars boots Cocos before the playable board is mounted.
                sceneReady(scene) {
                    if (device.dataset.build.includes('hero-wars')) {
                        return !!scene.getChildByName('Canvas')?.getChildByName('PixiRoot')?.children.length;
                    }
                    return !!scene.getChildByName('Level')?.children.length;
                },
                onKey,
                ready() {
                    screen.classList.replace('is-loading', 'is-playing');
                    poster.hidden = true;
                    turn.disabled = full.disabled = false;
                    fit();
                },
                failed() {
                    frame.remove();
                    screen.classList.remove('is-loading');
                    poster.querySelector('b').textContent = 'Try again';
                    poster.setAttribute('aria-label', 'Loading failed. Retry ' + frame.title);
                }
            });
            fit();
        });
    }

    function expand(on) {
        if (!active) return;
        active.classList.toggle('is-expanded', on);
        const full = active.querySelector('[data-action="full"]');
        full.classList.toggle('is-on', on);
        full.setAttribute('aria-label', on ? 'Exit fullscreen' : 'Fullscreen');
        fit();
        if (!on) keepVisible();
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
        keepVisible();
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
            if (device === active && event.target === device && event.propertyName === 'width') keepVisible();
        });
    }
    document.addEventListener('fullscreenchange', () => {
        if (active) expand(document.fullscreenElement === active);
    });
    document.addEventListener('keydown', onKey);
    document.addEventListener('hero-start', () => exit(false));
    Playables.watchPlayer(stage,
        () => active && !active.classList.contains('is-expanded') && !document.fullscreenElement,
        follow => {
            completeMotion?.();
            returnY = null;
            fit();
            if (follow) window.scrollTo({ top: scrollTarget(), behavior: 'instant' });
        },
        () => exit(false)
    );
})();
