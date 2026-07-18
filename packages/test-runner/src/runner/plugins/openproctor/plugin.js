// SPDX-FileCopyrightText: 2026 OpenProctor contributors
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-TAO-Commercial-License

/**
 * OpenProctor test-runner plugin (Phase B of the TAO CE integration).
 *
 * This plugin is intentionally QTI-agnostic and does NOT patch any TAO core
 * file. It is registered as a normal test-runner plugin and only activates
 * when the delivery is launched under proctoring (isProctoredSession).
 *
 * Responsibilities:
 *  - fetch the OpenProctor session config (microservice URL + feature flags)
 *    from the OpenProctor backend glue (apps/openproctor) via the public
 *    /openproctor-api endpoint.
 *  - lazily load the OpenProctor SDK (browser behavior monitoring + in-browser
 *    AI face analytics) and start it bound to the delivery execution alias
 *    (serviceCallId), which is the OpenProctor sessionId.
 *  - forward telemetry to the OpenProctor microservice.
 *  - stop the SDK on runner destroy.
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
 * Fetch the OpenProctor session config for a given delivery alias.
 * @param {String} alias - delivery execution id (serviceCallId)
 * @returns {Promise<{sessionId:String, microserviceUrl:String, features:Object}>}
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
        this.proctorHandle = null;
        this.started = false;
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

        // Start the SDK once the runner is ready, stop it on destroy.
        testRunner
            .on('ready.openproctor', () => {
                this.startProctoring();
            })
            .on('destroy.openproctor', () => {
                this.stopProctoring();
            });
    },

    /**
     * Lazily load the OpenProctor SDK and start monitoring.
     * The SDK is loaded on demand so it never affects non-proctored deliveries
     * or the initial bundle size.
     */
    async startProctoring() {
        if (this.started) {
            return;
        }
        this.started = true;

        let sessionConfig;
        try {
            sessionConfig = await fetchSessionConfig(this.alias);
        } catch (err) {
            // Non-fatal: proctoring is best-effort; the backend still records
            // the delivery lifecycle via the event subscriber.
            console.warn('[openproctor] could not load session config:', err);
            return;
        }

        try {
            const { Proctor } = await import(
                /* webpackChunkName: "openproctor-sdk" */
                '@openproctor/sdk'
            );

            this.proctorHandle = Proctor;
            Proctor.setup({
                sessionId: sessionConfig.sessionId || this.alias,
                telemetryServerUrl: sessionConfig.microserviceUrl || this.apiBase,
                onBehaviorViolation: violation => {
                    console.debug('[openproctor] behavior violation', violation);
                },
                onFaceAnalytics: result => {
                    console.debug('[openproctor] face analytics', result);
                },
                onTelemetryError: err => {
                    console.warn('[openproctor] telemetry error', err);
                }
            });
        } catch (err) {
            console.warn('[openproctor] SDK init failed:', err);
        }
    },

    /**
     * Stop the SDK and release media streams.
     */
    async stopProctoring() {
        if (this.proctorHandle && typeof this.proctorHandle.stop === 'function') {
            try {
                await this.proctorHandle.stop();
            } catch (err) {
                console.warn('[openproctor] stop failed:', err);
            }
        }
        this.proctorHandle = null;
        this.started = false;
    },

    destroy() {
        this.stopProctoring();
    }
});
