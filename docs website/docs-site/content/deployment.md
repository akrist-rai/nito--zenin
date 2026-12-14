---
title: Deployment & operations
description: Run the service locally, deploy on Free hosting, and understand its operating limits.
group: Build
order: 14
---

## Current deployment

The documentation is hosted on GitHub Pages. The API runs on a Render **Free** instance in Singapore at [nito-zenin-api.onrender.com](https://nito-zenin-api.onrender.com/docs). Readiness, a forecast request and browser-origin CORS have been verified. The deployed model remains synthetic-trained.

API automatic deployment is currently disabled: documentation changes do not rebuild the backend. Redeploy the backend deliberately when its code or reviewed artifact changes. The website publishes automatically from the main branch.

## Cost boundary

Use free plans only. No database, paid disk, paid GPU, custom domain purchase or always-on service is required. This is an educational research demo with availability limits. Kaggle training quota is account-dependent; save checkpoints frequently.

GitHub Pages supports public repositories on GitHub Free. It serves documentation and the browser interface, while the Python process runs separately. See [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits).

Render Free supports Python web services, sleeps after 15 idle minutes and shares 750 instance hours per workspace each month. Its filesystem is ephemeral; this app embeds its immutable model and writes no runtime data. Free availability has no production guarantee. See [Render's current Free documentation](https://render.com/docs/free).

Hugging Face's current policy requires PRO or Team for new standard Gradio/Docker compute Spaces. Eligible free ZeroGPU accounts have a different Gradio-only path, which is not the default REST hosting plan here. Do not buy a plan for this project. See [Spaces overview](https://huggingface.co/docs/hub/spaces-overview).

## Deploy the API

1. Sign in to Render using your GitHub account and open [Deploy this repository](https://render.com/deploy?repo=https://github.com/akrist-rai/nito--zenin).
2. Review `render.yaml`: one Python web service, `plan: free`, no database or disk. If Free is unavailable, stop rather than accepting an upgrade.
3. Deploy. Wait until `/readyz` returns HTTP 200. Copy the actual assigned HTTPS URL; do not assume a hostname.
4. Test `/v1/models`, obtain the example, and POST it to `/v1/forecast`. Check `data_kind` remains synthetic and the artifact hash matches.
5. Paste the URL into the playground. To set a default, set repository variable `NEXT_PUBLIC_API_BASE_URL` to that public URL and rebuild the docs. It is a public address, not a secret.

`CORS_ORIGINS` must contain the documentation origin, such as `https://akrist-rai.github.io`, without the repository path. `ARTIFACT_DIR` can select a reviewed replacement artifact. Optional `API_KEY` goes only in the hosting secret settings; for a private keyed deployment use an API client rather than distributing the key in the public website.

## Publish documentation

The GitHub Actions workflow builds the existing Next.js website as a static export at `/nito--zenin`. Enable Pages with GitHub Actions as its source. Future changes to documentation, workflow or public research files trigger a rebuild. The workflow runs the Astryx build check before deployment.

To preview the same configuration locally:

```bash
cd 'docs website/docs-site'
npm ci
NEXT_PUBLIC_BASE_PATH=/nito--zenin npm run build
npx astryx doctor --built out
```

Use a static server whose root contains the export at the `nito--zenin` subdirectory; this preserves production asset paths.

## Operations and rollback

Use `/readyz` for release checks and `/healthz` for process checks. Do not ping the free service just to prevent sleep. If limits are exhausted, allow the service to suspend. To roll back, redeploy a previous known-good source commit and bundled artifact together. Check the model hash after each deployment. Keep test credentials and raw datasets out of git.

The included Dockerfile provides another deployment route when a free Docker host is available. Binding defaults to port 7860 and can be changed with `PORT`. Only the small inference dependencies are installed.
