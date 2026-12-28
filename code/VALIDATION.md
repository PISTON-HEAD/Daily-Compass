# Validation

Validated locally on 28 December 2026.

- 15 automated tests pass, covering schedule validation, Indian calendar rollover, weekday rotation, DST handling, missed-task checks, session access, saved progress, config overrides, push encryption/provider validation, reminder claims/retries, expired subscriptions, offline navigation, and notification display/click handlers.
- Vite production build succeeds, including the service worker and app icons.
- Cloudflare Wrangler deployment dry run succeeds.
- Live local Cloudflare runtime: session login/logout, D1-backed state, IST settings, manifest, JavaScript service worker MIME type, and PNG app icons verified.
- Browser: responsive 390 × 844 layout, completion toggles, editor, reminder settings, persisted progress across reload, and no horizontal overflow verified.
- Offline browser: stopped the local server, reloaded the cached planner, checked a task, verified one pending local edit, restarted the server, and verified the edit synced. The temporary test check mark was restored to its original unchecked state.

Production deployment completed on 28 December 2026:

- Live URL: https://daily-compass.daily-compass.workers.dev
- D1 database created in APAC and initial migration applied.
- HTTPS app page, service worker, manifest, and PNG app icons return HTTP 200 with the expected MIME types.
- Production login succeeds; the authenticated state endpoint returns the configured four sections and Asia/Kolkata timezone. The session cookie is Secure and HttpOnly. Logout invalidates the test session.
- Runtime notification keys are installed and the authenticated state reports pushReady=true.
- Cloudflare API confirms workers.dev routing is enabled and the scheduled trigger is `*/10 * * * *`.
- No device was subscribed during deployment. No real push notification was sent.

Still pending: a real notification received on the user's installed iPhone web app, after the user enables reminders. Automated push tests mock the provider; they do not establish real Apple delivery.
