# Optional: saját CORS proxy (Cloudflare Worker)

A publikus CORS proxyk lassúak/408-at adnak. Stabil megoldás: saját ingyenes Cloudflare Worker.

```bash
npm create cloudflare@latest jmatv-proxy -- --type hello-world
# másold be a worker/proxy.js tartalmát src/index.js-be
cd jmatv-proxy && npx wrangler deploy
```

Deploy után a Pages buildnél állítsd be:
`VITE_PROXY=https://<worker-nev>.workers.dev/`
