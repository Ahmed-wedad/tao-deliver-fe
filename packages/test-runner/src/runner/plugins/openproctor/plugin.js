// SPDX-FileCopyrightText: 2026 OpenProctor contributors
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-TAO-Commercial-License

/**
 * OpenProctor test-runner plugin — LICENSE-SAFE LAUNCHER (Procorio/EUR-APSO model).
 *
 * This plugin is intentionally QTI-agnostic and does NOT patch any TAO core
 * file. It is registered as a normal test-runner plugin and only activates
 * when the delivery is launched under proctoring (isProctoredSession).
 *
 * CRITICAL LICENSE BOUNDARY:
 *   The proprietary OpenProctor browser runtime (camera / in-browser AI face
 *   analytics / telemetry) is NEVER bundled into this AGPL deliver bundle. It
 *   lives at a SEPARATE, EXTERNAL origin (the OpenProctor frontend app) and is
 *   launched via IMS LTI 1.3 Proctoring. This plugin only:
 *     - fetches the public session config (microservice URL + feature flags)
 *       from the OpenProctor backend glue via /openproctor-api,
 *     - opens the EXTERNAL vendor frontend in a separate window,
 *     - bridges lifecycle/ACS messages with it via window.postMessage.
 *   No `@openproctor/sdk`, TensorFlow or MediaPipe code is linked into TAO.
 */

import pluginFactory from 'taoTests/runner/plugin';
import { isProctoredSession } from '../../util/proctoring.js';

const PLUGIN_NAME = 'openproctor';

/**
 * Resolve the OpenProctor backend base URL.
 * In the TAO CE deployment the backend glue is exposed at /openproctor-api
 * (see etc/tao-ce/config/Caddyfile). We derive it from the current origin so
 * the plugin works on any tenant host without hard-coded URLs.
 * @returns {String}
 */
const resolveApiBase = () => `${window.location.origin}/openproctor-api`;

/**
 * Resolve the EXTERNAL OpenProctor frontend origin.
 * Configured via the `openproctorFrontendUrl` test-runner config value (set by
 * the delivery backend from OPENPROCTOR_FRONTEND_URL). Falls back to the same
 * origin's /openproctor-fe path for single-host dev deployments.
 * @param {Object} testConfig
 * @returns {String}
 */
const resolveFrontendUrl = testConfig => {
    const cfg = (testConfig && testConfig.openproctor) || {};
    if (cfg.frontendUrl) {
        return cfg.frontendUrl.replace(/\/+$/, '');
    }
    return `${window.location.origin}/openproctor-fe`;
};

/**
 * Fetch the OpenProctor session config for a given delivery alias.
 * @param {String} alias - delivery execution id (serviceCallId)
 * @returns {Promise<{sessionId:String, microserviceUrl:String, features:Object, sessionToken:String}>}
 */
const fetchSessionConfig = async alias => {
    const res = await fetch(`${resolveApiBase()}/api/v1/session/${encodeURIComponent(alias)}`, {
        headers: { Accept: 'application/json' }
    });
    if (!res.ok) {
        throw new Error(`OpenProctor session config failed: ${res.status}`);
    }
    return res.json();
};

export default pluginFactory({
    name: PLUGIN_NAME,

    install() {
        // NOTE: TAO's pluginFactory only copies known lifecycle hooks
        // (install/init/destroy/render) onto the instance. Custom async methods
        // such as startProctoring/stopProctoring are NOT attached, which is why
        // the previous version threw "this.startProctoring is not a function".
        // We therefore keep all logic in init()-scoped closures (see below) and
        // never reference this.startProctoring / this.stopProctoring.
        this.proctorWindow = null;
        this.started = false;
        this._onMessage = null;
    },

    init() {
        const testRunner = this.getTestRunner();
        const testContext = testRunner.getTestContext();

        // Only activate for proctored deliveries.
        if (!isProctoredSession(testContext)) {
            return;
        }

        const testConfig = testRunner.getConfig();
        const alias = testConfig.serviceCallId;

        this.alias = alias;
        this.apiBase = resolveApiBase();
        this.frontendUrl = resolveFrontendUrl(testConfig);

        // --- Closure-based start/stop (avoids pluginFactory method-attachment bug) ---

        // Build the vendor frontend URL (root route + query params). The vendor
        // frontend only serves its root route (`/`) and reads `?alias=&token=`
        // from the query string (see openproctor/app/page.tsx). The `/lti/start`
        // path is a BACKEND API route, NOT a frontend page, so we never use it.
        const buildFrontendUrl = sessionToken => {
            const url = new URL(`${this.frontendUrl}/`);
            url.searchParams.set('alias', this.alias);
            if (sessionToken) {
                url.searchParams.set('token', sessionToken);
            }
            url.searchParams.set('returnUrl', window.location.href);
            return url.toString();
        };

        // If the browser blocks the popup (no user gesture / popup blocker), show
        // a small, clickable fallback so the candidate can still open it manually.
        const showPopupFallback = url => {
            try {
                const banner = document.createElement('div');
                banner.id = 'openproctor-popup-fallback';
                banner.style.cssText =
                    'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);' +
                    'z-index:2147483647;background:#1f2937;color:#fff;padding:10px 14px;' +
                    'border-radius:8px;font:13px/1.4 sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.3);' +
                    'display:flex;gap:10px;align-items:center;';
                const msg = document.createElement('span');
                msg.textContent = 'Proctoring window was blocked. Open it manually:';
                const link = document.createElement('a');
                link.href = url;
                link.target = '_blank';
                link.rel = 'noopener';
                link.textContent = 'Open proctoring';
                link.style.cssText = 'color:#93c5fd;text-decoration:underline;';
                banner.appendChild(msg);
                banner.appendChild(link);
                document.body.appendChild(banner);
                // Auto-remove once the window reports ready (or after 30s).
                const remove = () => banner.remove();
                window.addEventListener('message', function onReady(e) {
                    if (e.origin === this.frontendUrl && e.data && e.data.type === 'openproctor:ready') {
                        remove();
                        window.removeEventListener('message', onReady);
                    }
                }.bind(this));
                setTimeout(remove, 30000);
            } catch (err) {
                console.warn('[openproctor] could not render popup fallback:', err);
            }
        };

        const start = async () => {
            if (this.started) {
                return;
            }
            this.started = true;

            // OPEN THE WINDOW SYNCHRONOUSLY, BEFORE any `await`. Browsers only
            // allow window.open() inside a user-gesture call stack; the
            // `ready.openproctor` event fires from the runner's ready sequence
            // (triggered by the candidate's "Start" click), so opening here keeps
            // it gesture-adjacent. If we deferred it until after the async
            // fetchSessionConfig() resolved, the browser would block it as
            // "not triggered by user" — which is the popup-blocker you hit.
            // We open a blank window first, then navigate it once we have the token.
            let win = null;
            try {
                win = window.open('about:blank', 'openproctor', 'width=420,height=680');
            } catch (err) {
                console.warn('[openproctor] could not open vendor window:', err);
            }
            this.proctorWindow = win;

            let sessionConfig;
            try {
                sessionConfig = await fetchSessionConfig(this.alias);
            } catch (err) {
                // Non-fatal: proctoring is best-effort; the backend still records
                // the delivery lifecycle via the event subscriber.
                console.warn('[openproctor] could not load session config:', err);
                return;
            }

            // Open the EXTERNAL vendor frontend (separate origin) — never bundled
            // into TAO. Pass the alias + provisional sessionToken via the URL so
            // the vendor runtime can authenticate telemetry without a shared secret.
            const url = buildFrontendUrl(sessionConfig.sessionToken);
            if (win && !win.closed) {
                win.location.href = url;
            } else {
                // Popup was blocked (win is null or already closed). Offer a manual
                // fallback so the candidate is not silently left without proctoring.
                console.warn('[openproctor] popup blocked — showing manual fallback');
                showPopupFallback(url);
            }

            this._setupPostMessage(testRunner);
        };

        const stop = async () => {
            this._teardownPostMessage();
            if (this.proctorWindow && !this.proctorWindow.closed) {
                try {
                    this.proctorWindow.postMessage({ type: 'openproctor:destroy' }, this.frontendUrl);
                    this.proctorWindow.close();
                } catch (err) {
                    console.warn('[openproctor] stop failed:', err);
                }
            }
            this.proctorWindow = null;
            this.started = false;
        };

        this._setupPostMessage = runner => {
            this._onMessage = event => {
                // Only accept messages from the configured external vendor origin.
                if (event.origin !== this.frontendUrl) {
                    return;
                }
                const data = event.data || {};
                if (data.type === 'openproctor:acs') {
                    // Assessment Control action (pause/resume/terminate) relayed
                    // from the proctor console via the microservice.
                    const action = data.action;
                    if (action === 'pause') runner.pause();
                    else if (action === 'resume') runner.resume();
                    else if (action === 'terminate') runner.terminate();
                }
            };
            window.addEventListener('message', this._onMessage);
        };

        this._teardownPostMessage = () => {
            if (this._onMessage) {
                window.removeEventListener('message', this._onMessage);
                this._onMessage = null;
            }
        };

        // Start once the runner is ready, stop on destroy.
        testRunner
            .on('ready.openproctor', () => start())
            .on('destroy.openproctor', () => stop());
    },

    destroy() {
        if (this._teardownPostMessage) {
            this._teardownPostMessage();
        }
        if (this.proctorWindow && !this.proctorWindow.closed) {
            try {
                this.proctorWindow.close();
            } catch (err) {
                console.warn('[openproctor] destroy failed:', err);
            }
        }
        this.proctorWindow = null;
        this.started = false;
    }
});
