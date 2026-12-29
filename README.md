<div align="center">
  <a href="https://felladrin-minisearch.hf.space">
    <img src="client/public/favicon.png" alt="MiniSearch logo" width="76" height="76" />
  </a>
  <h1>MiniSearch</h1>
  <p><strong>Private AI search that runs in your browser.</strong></p>
  <p>
    <a href="https://felladrin-minisearch.hf.space"><img alt="Live Demo" src="https://img.shields.io/badge/Live_Demo-Hugging_Face-FFD21E?logo=huggingface" /></a>
    <a href="https://github.com/felladrin/MiniSearch/actions/workflows/ci.yml"><img alt="CI status" src="https://github.com/felladrin/MiniSearch/actions/workflows/ci.yml/badge.svg" /></a>
    <a href="https://github.com/felladrin/MiniSearch/pkgs/container/minisearch"><img alt="Docker image" src="https://img.shields.io/badge/ghcr.io-felladrin%2Fminisearch-2496ED?logo=docker&logoColor=white" /></a>
    <a href="license.txt"><img alt="License" src="https://img.shields.io/github/license/felladrin/MiniSearch" /></a>
    <a href="https://github.com/felladrin/MiniSearch/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/felladrin/MiniSearch?style=flat&logo=github" /></a>
  </p>
  <img src="https://github.com/user-attachments/assets/f8d72a8e-a725-42e9-9358-e6ebade2acb2" alt="MiniSearch answering a query: an AI response with citations above the search results" width="720" />
</div>

## About

MiniSearch is a self-hosted search engine with an AI assistant.

The AI can run entirely inside your browser tab, on GPU or CPU, so a working setup needs no API key, no separate inference server, and no third party seeing your queries. Web results come from a bundled [SearXNG](https://github.com/searxng/searxng) metasearch instance, are reranked locally, and the whole thing ships as a single Docker container.

### About this fork

This fork is very simple:

- allows connection with an existing SearXNG instance & strips in-image SearXNG
- allows building with a BASE_PATH for ue with reverse proxies
- ships with a slightly modified default system instruction

Created strictly for personal use. No support provided.


## Features

- **Private by design.** No tracking, no telemetry, no accounts. Search history, cached results, and chats are stored in your browser and never leave your machine.
- **AI in your browser.** Pick from several curated models that run on WebGPU where available and on CPU elsewhere. Models are downloaded once and cached by the browser.
- **Any backend you like.** Connect an OpenAI-compatible API (Ollama, LM Studio, vLLM, llama.cpp server, or a hosted provider), use the crowdsourced AI Horde, or let the server proxy your own API without exposing its key.
- **A real search pipeline.** Text and image results aggregated by SearXNG, reranked locally by a cross-encoder model, cached, and rate-limited; all inside the container.
- **Answers you can verify.** Responses cite the sources they draw from, support follow-up questions with conversation memory, reveal the model's reasoning on demand, and can be read aloud.
- **Local history and analytics.** Fuzzy-searchable history with pinning and full-session restore, plus usage statistics and an activity heatmap. Retention is configurable, and storage stays in the browser.
- **Fits your workflow.** Set it as your browser's default search engine, trigger it from Raycast, embed it in your own pages, and optionally protect your instance with access keys.

## Quick start

Build from source & run with podman:

```
podman build . -t localhost/minisearch:latest
```

For base path support:

```
podman build --build-arg BASE_PATH=/subpath/ . -t localhost/minisearch:latest
```

## How it works

<!-- Drawn by PR Lens from docs/diagrams/how-it-works.graph.json. After editing that file, run `npx @coldtea/pr-lens-cli@latest render docs/diagrams/how-it-works.graph.json -o <scratch dir>` and copy its overview-* and search-flow-* SVGs over the how-it-works-overview-* and how-it-works-flow-* files. -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/how-it-works-overview-dark.svg">
  <img alt="The search UI, IndexedDB and the in-browser model run in your browser. The app server, SearXNG and the reranker run in the Docker container. SearXNG asks the search engines on the web, and the browser can call a remote AI API instead of the in-browser model." src="docs/diagrams/how-it-works-overview-light.svg">
</picture>

<details>
<summary>Follow one search from the query to the answer</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/how-it-works-flow-dark.svg">
  <img alt="Sequence of one search: the browser misses its cache and calls the app server, which asks SearXNG, which asks each search engine. The reranker orders the merged results, the browser caches them, and the in-browser model writes a cited answer that is saved to history." src="docs/diagrams/how-it-works-flow-light.svg">
</picture>

</details>

Your query goes to the app server, which asks the bundled SearXNG instance to aggregate results from multiple search engines. The server reranks them with a small cross-encoder model before returning them, and the browser caches them locally. If the AI response is enabled, the assistant reads the top results and writes a cited answer, either with a model running in your browser or through the backend you configured. The full picture is in [docs/overview.md](docs/overview.md).

## Configuration

MiniSearch works out-of-the-box, but you can customize it if you want. More details at [docs/configuration.md](docs/configuration.md).

## FAQ

<details>
<summary>How do I make it my browser's default search engine?</summary>

Add a custom search engine in your browser settings using the pattern `http://localhost:7860/?q=%s`, replacing the host with your instance's address. Your search term replaces `%s`.

</details>

<details>
<summary>How do I search from Raycast?</summary>

Add [this Quicklink](https://ray.so/quicklinks/shared?quicklinks=%7B%22link%22:%22https:%5C/%5C/felladrin-minisearch.hf.space%5C/?q%3D%7BQuery%7D%22,%22name%22:%22MiniSearch%22%7D) to Raycast, and edit it to point to your own instance if you have one.

</details>

<details>
<summary>Can I use my own models through an OpenAI-compatible API?</summary>

Yes. Open the menu, set "AI Processing Location" to `Remote server (OpenAI-compatible API)`, then fill in the base URL, and optionally an API key and a model name. If the model is left blank, it is picked from the ones the API lists.

</details>

<details>
<summary>Can others use my instance with my API key without seeing it?</summary>

Yes. Configure the `INTERNAL_OPENAI_COMPATIBLE_API_*` variables from the Internal API configuration table in [docs/configuration.md](docs/configuration.md) and restart the container. A new option with the name you chose appears in the "AI Processing Location" menu, and the key stays on the server.

</details>

## Contributing

See the [Contributing Guidelines](.github/CONTRIBUTING.md), [Code of Conduct](.github/CODE_OF_CONDUCT.md), and [Security Policy](.github/SECURITY.md).

## Releases

[Each release](https://github.com/felladrin/MiniSearch/releases) is cut with a CalVer tag (`YYYY.M.D`). Notable changes are documented in the [Changelog](changelog.md).

## License

[Apache License 2.0](license.txt)
