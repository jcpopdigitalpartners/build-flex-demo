# Boltline Sales Accelerator

A Next.js sales pipeline and enablement demo using fictional, synthetic data.

## Local development

Install dependencies and start the local app:

```bash
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). AI-generated action plans and metric answers use a local Ollama service and are not available in the GitHub Pages deployment.

## GitHub Pages deployment

The `Publish sales demo` workflow builds a static export and deploys it to GitHub Pages when changes are pushed to `main`; it can also be started manually from the Actions tab.

For initial setup, open the repository's **Settings → Pages** and select **GitHub Actions** as the build and deployment source. The workflow reads the Pages base path at build time, so it supports both project sites and user or custom-domain sites.

The static deployment does not include a server or Ollama; AI generation remains available when running the app locally with Ollama configured.
