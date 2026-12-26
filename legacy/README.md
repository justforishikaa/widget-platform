# Render-only legacy endpoint (staging)

This candidate serves existing `?embed=1` URLs without the editor, account interface, Supabase Auth, or private storage client. Standard widget parameters and local interaction state use the original URL format. Paths without embed mode show a link to the private hosted editor. Private image references and signed-media URLs show a private link instead of loading media publicly.

Only use public embed URLs for non-sensitive content. Notion cannot reliably render an embed that needs external sign-in. This branch is for testing only; do not replace the live legacy site before compatibility tests, user's device-local sync, and the user's explicit cutover decision.
