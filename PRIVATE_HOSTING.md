# Private Widget Studio staging

This branch is separate from the existing GitHub Pages deployment. Cloudflare Workers uses this branch for the private editor. It uses the existing Supabase Auth project and storage; it does not migrate or delete user data.

- Worker configuration: `wrangler.jsonc`.
- Access gate: `worker.mjs` verifies an authenticated, confirmed Supabase user on the server and restricts access to a production-only encrypted `AUTHORIZED_EMAILS` secret. Never commit the secret.
- Tests: `node tests/check-syntax.cjs && node tests/private-worker.mjs`.
- Deployment: `npx wrangler deploy --keep-vars`; stay on the Workers Free plan. Preview URLs and builds are disabled.
- Add the exact new production URL to Supabase Auth Redirect URLs before testing Google login or password recovery. Do not remove existing redirect URLs during staging.
- Verify login, correct profile name, saved widgets, favorites and private media for each intended person; verify sign-out, unauthorized and direct URL requests cannot serve the editor.
- Existing legacy Notion links must keep their current functionality until a separately tested migration is ready. Private data must never be exposed in an anonymously served renderer. Do not retire the prior public editor before the hosted editor and legacy embed plan are verified.
