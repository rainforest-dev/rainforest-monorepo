# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Monorepo Structure

Nx 23.2.1 monorepo using pnpm workspaces (pnpm@11.7.0):

- **apps/personal-website** - Astro 6 + SSR personal website (primary app), deployed on Vercel
- **apps/personal-website-e2e** - Playwright e2e tests against `nx dev personal-website` (the Vercel adapter has no local preview): the theme switch, the portfolio `?tech=` filter in both languages, and the WebMCP site tools through a stand-in `document.modelContext`
- **apps/personal-liff** - Next.js 16 LINE LIFF app (dev port 9000, self-signed HTTPS via `--experimental-https`)
- **apps/personal-liff-e2e** - Playwright e2e tests
- **apps/personal-calibre** - Next.js Calibre library browser, shipped as a Docker image
- **apps/personal-calibre-e2e** - Playwright e2e tests
- **apps/library-hall** - Next.js 3D hall at the root of `library.rainforest.tools` (dev port 8087), shipped as a Docker image. It also serves the library MCP at `/api/mcp`: `search_library` over every collection or the ones named (`in=` on `/api/search`), plus the book, notebook and reading-room tools forwarded to their apps (`LIBRARY_<NAME>_URL` + `LIBRARY_<NAME>_MCP_SECRET` for `BOOKS`, `NOTEBOOKS`, `RACK`). Its static page gathers every collection's `/api/hall-items` through `/api/items`, so the way back from a book is a bfcache restore; a non-bfcache return shows the last frame as a poster until the scene redraws. Its `/api/agent` is the one library assistant for every collection, same-origin on `library.rainforest.tools`: one model chain from `LIBRARY_AGENT_MODELS` (e.g. `anthropic/claude-sonnet-5-5,local/gemma4:12b-mlx`, each falling to the next; unset, the assistant is off), the whole library MCP's read-only tools run on the server, and the ui-sdk agent bridge runs `snapshot` / `query` / `act` in the browser on whichever page the reader has open; `/api/agent/tools` lists the same tools for a browser's own agent over WebMCP. `/desk` puts every shelf behind four ui-sdk controls with that assistant mounted full-page beside them
- **apps/library-hall-e2e** - Playwright e2e tests against a production build and a fictional collections server
- **apps/personal-notebook** - Next.js Bullet Journal notebook app at `/notebooks` (Next `basePath`; dev port 8086), shipped as a Docker image. Owns the notebook DB, page images, OCR and the notebook MCP tools; calibre forwards those tools to it and redirects its old `/notebooks` links
- **apps/personal-notebook-e2e** - Playwright e2e tests
- **apps/reading-room** - Astro + React reading room of the library (renamed from rss-manager): the rack at `/rack` (reading-queue shelves, `/rack/sources` registry desk) and `/kb`, reserved for the knowledge base; shipped as a Docker image. `/rack/mcp` serves its six read-only tools (`libs/reading-tools`) for the hall to forward, behind `RACK_MCP_SECRET` and a login header
- **apps/reading-room-e2e** - Playwright e2e tests against a generated fictional vault and a local feed server
- **apps/personal-memories** - Astro + React memories album (dev port 3004, bound to 127.0.0.1); private data stays outside the repo, and the homelab image mounts it read-only behind the Cloudflare Access gate
- **apps/personal-memories-e2e** - Playwright e2e tests
- **libs/personal-data** - Profile, work history and project data, read by the website and its MCP tools
- **libs/personal-portfolio** - Case study content and the MCP registrations that expose it
- **libs/web-ai** - Framework-free Chrome built-in AI helpers (Prompt API probe and sessions), used by the website and personal-memories
- **libs/mcp-kit** - Framework-free MCP server kit: a stateless `(Request) => Response` handler, `defineTool`/`registerTools` over zod v4 shapes, result and error helpers, `gatewayAuth` for the OAuth gateway's shared-secret header, and `forwardTools`/`httpToolCaller` to serve another server's tools
- **libs/page-agent** - The page agent every app can mount, given tools and no script: no routing rules in its prompts and no step, token or message cap, only a five-minute timeout on a reply and a 4 MiB request body (read a chunk at a time). `agentModels` reads a `<PREFIX>_MODELS` chain (`anthropic/…`, `local/…` for an OpenAI-compatible server), `fallbackModel` moves to the next model when one fails, and `pageAgentResponse` streams an AI SDK run whose `snapshot` / `query` / `act` tools have no `execute`, so the ui-sdk agent bridge answers them in the browser; `readAgentRequest` keeps only user and assistant text and tool parts. With `render: true` the agent also gets `render`, a tree of any ui-sdk part (every module of `@ui-sdk/react`) or lowercase HTML/SVG tag, with `{ $data }` JSON pointers into the conversation's tool results and `$each` to repeat over them; the server checks it (`checkViewSpec`: unknown parts, script-like tags, event handlers, `javascript:` URLs) and returns the reasons so the model repairs it, and `ui_sdk_docs` serves a module's own docs. A `Scene` node is a three.js canvas holding the 45 parts of `@json-render/react-three-fiber` (meshes, lights, cameras, motion, effects), each checked against that package's own prop schemas; a colour may be a theme variable, files load from the site only, and three.js loads only with the first scene. The part list, docs excerpt and browser registry are generated by `libs/page-agent/scripts/ui-sdk-gen.mjs` (run it after upgrading `@ui-sdk/react`; a test fails on a version mismatch). `@rainforest-dev/page-agent/react` holds `usePageAgentChat` (runs the bridge calls, resends only after a page tool, trims old page reads), `PageAgentView` (draws the latest render with the real ui-sdk parts, loaded on first use, so the bridge can work them too) and `PageAgentChat`, the panel both apps mount with its strings as `labels`. An app that draws views imports `@rainforest-dev/page-agent/tailwind.css`, which also gives rendered parts a plain look in the theme. `rateLimiter` is the in-memory per-visitor cap a public route puts in front of the model. `pageAgentHandlers` is a whole `/api/agent` route (GET says whether a model is set, POST streams a reply; `readOnly` keeps only tools annotated `readOnlyHint`), `PageAgentWorkspace` a whole assistant page (view beside chat, its own bridge) with `pageAgentLabels` for the zh/en strings, and `@rainforest-dev/page-agent/testing` the scripted OpenAI-compatible stand-in model every e2e suite plays. An MCP tool's content blocks reach the model as plain data with images left out. Every assistant page also works with no model: `usePageWebMcp` offers a browser's own agent, over WebMCP, `render` (the same checked tree, `$data` pointing into the results of the calls this page answered, or `data` handed in) and every tool `pageToolsHandlers` lists at `/api/agent/tools` (the app's read-only tools and `ui_sdk_docs`); `useLatestView` shows whichever view came last. A render is drawn while the model is still writing it (`phase: 'drawing'`: each node as it arrives, unknown or half-written nodes as outlines, a turning border round the view), a refused one shakes while the model fixes it, and a node's optional `id` is its React key, so a redraw keeps it. `createPageBridge` is the ui-sdk bridge with the agent made visible: its cursor goes to each control it works (and refuses `data-agent-confirm` steps as before), and a line sweeps the page when it reads it; none of it moves under `prefers-reduced-motion`. The reader can pick one part of a view (a node with an `id`) and ask about it: the server tells the model which part, `render_patch` swaps only that node, and the page shows the change marked as a proposal over the old part until the reader applies it or keeps the old one. One generation state (`generationState`: waiting, drawing, rewriting, repairing, proposal, failed, idle, with the latest reply's steps) feeds both the chat, which ticks off each tool step with its time and shows how long the reply has taken, and the shared motion layer: the CSS keys on the view's `data-generation` and its nodes' marks, `useRelayout` glides a named node to its new place after a redraw, and a reply that broke off or ended refused leaves the last good view standing with a retry. In the chat, a reply's tool steps fold into one footprint line (open when one failed) with a pointer to the view, and any part of a view with an `id` offers "ask this". `usePageWebMcp` takes the page's bridge too and records each call a browser's agent makes; `WebMcpBanner` shows those calls with a stop that takes every tool back until resumed. Given a `conversation` store (`indexedDbConversation`) and the `page` it is on, `usePageAgentChat` picks the conversation up on the next page load with its views closed, sends each message with the page (on a chip the reader can take off; the server tells the model), and the chat marks where the conversation moved page. The website's lab lists only `ui_sdk_docs` there, since its content tools are already on WebMCP from the command palette. personal-website mounts it at `/lab/assistant` and `/zh/lab/assistant` (`/api/agent`, env prefix `SITE_AGENT`, the site's seven MCP tools, 60 requests per visitor per 10 minutes; unset, the assistant is off and the page still works by hand); `/lab/agent` is the bring-your-own-agent WebMCP page. The library collections share one assistant, library-shell's `LibraryAgent` in every page's bar, served by library-hall's `/api/agent` (`LIBRARY_AGENT`) with the library MCP's read-only tools; library-hall's `/desk` is its full-page form. personal-memories, behind its own access gate, keeps its own `/assistant` page (`MEMORIES_AGENT`) with its own read-only tools; unset, it is off
- **libs/notebook-tools** - The nine notebook MCP tool definitions, run by personal-notebook and forwarded by personal-calibre
- **libs/book-tools** - The Calibre book MCP tool definitions, run by personal-calibre and forwarded by library-hall
- **libs/reading-tools** - The reading room's six read-only MCP tools (queue, sources, topics, events, knowledge-base search and pages), run by reading-room at `/rack/mcp` and forwarded by library-hall
- **libs/library-contract** - Framework-free contract for the one-hostname library (`library.rainforest.tools`): collection paths, the `hall-items` schema, shared URL filter params, the `library-prefs` cookie, the locales (`zh`, `en`) and their negotiation, and cross-tab messages
- **libs/library-shell** - React shell every library app shares: `LibraryBar`, the one top bar (library name back to the hall, collection switcher, the app's own controls, library-wide search, language) with the phone tab bar under it; `SectionNav`, a collection's second level in the row under the bar (a search within the collection goes there, never in place of the bar's); `LibraryBreadcrumb` (collection › … › page) on every detail page; `--library-top`, where sticky columns start under the bar and that row; the filters/content/pane layout, collection nav and phone tab bar, cross-document View Transitions, Speculation Rules, the `/_shell` fonts and same-origin shared state, and i18n: i18next with each app's typed `zh`/`en` dictionaries, `LibraryI18nProvider`/`useLibraryT`, and the `LocaleSwitch` that stores the reader's pick in `library-prefs`. A Next app renders under an `app/[lang]` segment its proxy rewrites to, so URLs carry no locale and static pages stay static. An app that uses it runs `tools/library-shell/sync-assets.mjs` to serve `/_shell` from `public/`. `LibraryBar` also carries `LibraryAgent`, the library assistant's button and side panel on every page (chat, the latest generated view, and the page's tools, `render` and the library's tools offered over WebMCP), talking to the hall's `/api/agent`; the panel's code loads on the first open, or at once in a browser with WebMCP. The panel keeps one conversation in IndexedDB across every collection, and the bar's search box hands its words to the assistant (its ask row, or ⌘/Ctrl+Enter). On a phone the panel is a bottom sheet at three heights (peek, half, full) that its handle drags or steps between; on a dual-screen device held open it takes the right screen with the input at the top. `assistant={false}` leaves it out (an old hostname, or the desk, which mounts its own); an app that shows it imports `@rainforest-dev/page-agent/tailwind.css`
- **libs/rainforest-ui** - Lit web components library with Tailwind CSS v4.1 + Material Design 3

## Essential Commands

```bash
# ALWAYS use nx commands, NEVER npm scripts directly
pnpm nx dev personal-website          # Astro dev server
pnpm nx dev personal-liff            # Next.js dev server (port 9000)
pnpm nx build <project>              # Build project (auto-builds dependencies)
pnpm nx test rainforest-ui           # Run Vitest unit tests
pnpm nx e2e personal-liff-e2e        # Run Playwright e2e tests
pnpm nx lint <project> --fix         # Lint with auto-fix
pnpm nx affected -t lint test typecheck  # Run affected tasks (for CI)

# Single test file
pnpm nx test rainforest-ui -- src/path/to/file.test.ts

# Nx utilities
pnpm nx graph                        # Visualize project dependencies
pnpm nx sync                         # Sync TypeScript project references
pnpm exec nx release                  # Version and release libraries
```

## Critical Architecture

### Dependency Chain

personal-website → @rainforest-dev/rainforest-ui (via `workspace:*`)

The `dependsOn: ["^build"]` is configured in `apps/personal-website/package.json` under `nx.targets.build` and `nx.targets.dev`, so building personal-website automatically builds rainforest-ui first.

### Shared Theme

Every app gets its colours, radius and light/dark switching from one Tailwind plugin,
[libs/rainforest-ui/src/tailwindcss/shadcn.ts](libs/rainforest-ui/src/tailwindcss/shadcn.ts):

```css
@import 'tailwindcss';
@plugin "@rainforest-dev/rainforest-ui/tailwindcss/shadcn";
```

`personal-website`, `personal-calibre` and `reading-room` all load it. Every token is derived from a
single `--seed` with `oklch(from var(--seed) L C h)`, so changing the seed re-themes all three.
Beyond the stock shadcn set it defines `success` / `warning` / `info`, `chart-1..5` and `sidebar-*`.
Each app sets its own `--radius` in `@theme`: a plugin's `addBase` lands in `@layer base`, which
would silently beat `@theme`.

- Style with semantic utilities (`bg-muted`, `text-muted-foreground`, `bg-success/15`). Raw palette
  classes (`text-gray-500`, `bg-violet-600`) and hex literals bypass the seed and do not switch
  scheme.
- The tokens follow `prefers-color-scheme` unless an ancestor carries `data-scheme="light|dark"`.
  Tailwind's `dark:` variant only ever follows the OS, so it disagrees with a forced
  `data-scheme`; reach for a token before a `dark:` utility. Do not add a `.dark` class variant;
  the plugin never sets one.
- UI type is Inter (`--font-sans`). Lora is the website's editorial serif only.
- The plugin resolves from `dist/`, so consuming apps need `dependsOn: ["^build"]`.

`personal-liff` is still the unstyled `create-liff-app` scaffold on Mantine and does not load it.

### rainforest-ui Multi-Entry Build

The library uses glob-based entry points in [vite.config.ts](libs/rainforest-ui/vite.config.ts):

```typescript
entry: {
  index: 'src/index.ts',
  'tailwindcss/md3': 'src/tailwindcss/md3.ts',
  ...Object.fromEntries(
    glob.sync('src/{lit,utils}/**/!(*.spec|*.test).ts')
      .map((e) => [e.replace('src/', '').replace('.ts', ''), e])
  )
}
```

**Key implication**: Every `.ts` file in `src/lit/` and `src/utils/` becomes an entry point. Deep imports work automatically:

```typescript
import '@rainforest-dev/rainforest-ui/lit/design-system/colors';
import { sourceColorFromImageBytes } from '@rainforest-dev/rainforest-ui';
```

### Astro Custom Elements

[astro.config.mjs](apps/personal-website/astro.config.mjs) registers Material Web Components and custom components:

```javascript
vue({
  template: {
    compilerOptions: {
      isCustomElement: (tag) =>
        tag.startsWith('md-') ||
        tag.startsWith('rf-') ||
        ['iconify-icon'].includes(tag),
    },
  },
});
```

Components from `@material/web` (md-_) and rainforest-ui (rf-_) work in Astro/Vue without framework wrappers.

### React Wrappers for Material Web

See [apps/personal-website/src/components/md3.ts](apps/personal-website/src/components/md3.ts) for the pattern:

```typescript
import { createComponent } from '@lit/react';
export const FilterChip = createComponent({
  tagName: 'md-filter-chip',
  elementClass: MdFilterChip,
  react: React,
  events: { onClick: 'click' },
});
```

### Vercel SSR Adapter

`astro.config.mjs` uses `@astrojs/vercel` with `output: 'server'`, Vercel Web Analytics, and Vercel image service enabled. The site deploys to `https://rainforest.tools`.

### PWA

`personal-website` uses `@vite-pwa/astro` (wraps `vite-plugin-pwa`). PWA config lives in `astro.config.mjs`. Service worker is registered via `virtual:pwa-register` in `src/pwa.ts`. `devOptions.enabled: true` means the service worker is active in dev mode too.

> **Note**: `astro-compress` is loaded via dynamic import (`(await import('astro-compress')).default()`) due to ESM compatibility constraints.

## TypeScript Configuration

- **Strict mode enabled** with aggressive flags (`noUnusedLocals`, `noImplicitReturns`)
- **Composite project references** - run `pnpm nx sync` if references drift
- **Target ES2022** defined in [tsconfig.base.json](tsconfig.base.json)

## Code Style

### Prettier

Configured with `singleQuote: true` and `prettier-plugin-tailwindcss` for Tailwind class sorting. Run with:

```bash
pnpm prettier --write <file>
```

### Import Sorting (Enforced)

ESLint uses `simple-import-sort` - imports must be alphabetically sorted:

```bash
pnpm nx lint <project> --fix  # Auto-sort imports
```

### Imports

- Apps: `@/*` maps to `src/*` in every app. A cross-directory import uses the alias and goes
  through that directory's barrel `index.ts` (`@/components/library`), never `../`; lint fails on
  `../` under `apps/*/src`. A same-directory import uses `./file`. A module never imports its own
  directory's barrel or an ancestor's: when the target sits in an ancestor directory, import the
  file itself through the alias (`@/utils/env`, not `@/utils`).
- A barrel never mixes environments. Server-only modules (DB access, `node:` built-ins,
  `server-only`) live in their own directory behind their own barrel (`lib/server`), so a client
  component that imports a barrel cannot drag server code into the browser bundle. In Next.js a
  barrel must not mix `'use client'` modules with server-only ones. Compare the client bundle
  before and after adding a barrel: calibre and memories each caught a leak that way.
- Import these by file, not through a barrel:
  - Astro islands (components rendered with `client:*`). Astro builds one hydration chunk per
    import, so a barrel merges every island it re-exports into one chunk that each page loads.
  - `.astro` components and side-effect scripts (`personal-memories/src/scripts/*`).
- A Next.js app that uses barrels declares `"sideEffects": ["**/*.css"]` in its `package.json`.
  Without it Turbopack keeps every re-export of a client-component barrel, as it did in calibre.
- Relative paths that stay, because the tool cannot resolve the alias:
  - `personal-memories/src/cli` and `src/lib/ingest`, which plain `node` runs. Their own
    `eslint.config.js` turns the `../` rule off there.
  - Tailwind `@reference` in a `<style>` block, and Vite dynamic imports built from a variable
    (``import(`../locales/${lng}.json`)``), which must start with `./` or `../`.
- Packages: consumers import the package root or a declared subpath entry
  (`@rainforest-dev/rainforest-ui/interaction`); deep file paths are not part of the API. Inside
  `libs/*`, keep relative imports: tsconfig `paths` are not rewritten in the emitted `.d.ts`.
- `import-x/no-cycle` runs in lint and fails CI on any cycle. Type-only imports (`import type`)
  do not count as edges, and it cannot see edges inside `.astro` or `.vue` files.

### Module Boundaries

ESLint enforces Nx module boundaries with `@nx/enforce-module-boundaries` rule. Projects can only import from declared dependencies in package.json.

### rainforest-ui Lint Rules

`libs/rainforest-ui` uses `eslint-plugin-lit` (`flat/recommended`) and `eslint-plugin-storybook` (`flat/recommended`). Story files must import types from `@storybook/web-components-vite` (the framework package), not `@storybook/web-components` (the renderer).

## Testing

- **Vitest 4** projects are discovered by the `@nx/vitest` Nx plugin (`nx.json`), not a `vitest.workspace.ts` file
- Tests use `.test.ts` or `.spec.ts` suffixes
- Coverage outputs to `coverage/<project-name>/`
- rainforest-ui uses jsdom environment

## Storybook

```bash
pnpm nx storybook rainforest-ui      # Dev server
pnpm nx build-storybook rainforest-ui # Build static site
```

Stories live in [libs/rainforest-ui/stories/](libs/rainforest-ui/stories/) using Storybook 10 + Web Components format.

**Storybook 10 config pattern**: Addon and framework names in `.storybook/main.ts` must be wrapped with `getAbsolutePath()` (defined in the file using `import.meta.resolve`). Do not pass bare strings.

## Astro 6 — Content Collections

Content collection config lives at `apps/personal-website/src/content.config.ts` (not `src/content/config.ts` — that was the Astro 5 location).

Always import `z` from `astro/zod`, not from `astro:content` (deprecated) or bare `zod`:

```typescript
import { defineCollection, reference } from 'astro:content';
import { z } from 'astro/zod';
```

Zod v4 top-level validators replace deprecated string-chained ones:

```typescript
// ✅ Zod v4
z.url();
z.email();

// ❌ deprecated
z.string().url();
z.string().email();
```

## pnpm Catalogs

Shared dependency versions are defined in `pnpm-workspace.yaml` under the `catalog:` key. When adding a package that already has a catalog entry (`react`, `react-dom`, `next`, `lit`, `tailwindcss`, `@tailwindcss/vite`, `@tailwindcss/typography`, `@material/material-color-utilities`, `@types/node`, `@types/react`, `@types/react-dom`, `typescript`), use `"catalog:"` as the version string in `package.json`:

```json
"react": "catalog:"
```

Run `pnpm install` after editing versions in `pnpm-workspace.yaml`.

## i18n (personal-website)

Uses i18next with:

- Translations in [apps/personal-website/locales/{en,zh}/](apps/personal-website/locales/)
- Settings in `src/utils/i18n/settings.ts`
- Astro i18n config uses `fallbackLng` and `supportedLngs` from settings

## Markdown Rendering

Astro markdown configured with:

- `remark-math` + `rehype-katex` for LaTeX math
- Shiki syntax highlighting with Material Theme (light/dark variants)

## CI/CD

[.github/workflows/ci.yml](.github/workflows/ci.yml) runs on Node 24:

```bash
pnpm format:check
pnpm nx affected -t lint test typecheck
```

Caches the pnpm store via `actions/setup-node` with `cache: 'pnpm'`. Nx Cloud distribution across 3 `linux-medium-js` agents is opt-in: it runs only when the repository variable `NX_CLOUD_ENABLED` is `true`, and no such variable is set, so CI runs without Nx Cloud.

### Docker images

The homelab images (`personal-memories`, `reading-room`, `personal-calibre`, `personal-notebook`, `library-hall`) never build
inside Docker. `nx bundle <app>` builds the app through the normal `^build` chain and writes a
self-contained runtime directory to `dist/artifacts/<app>`: the `@vercel/nft` trace of the Astro
server entry, or Next's standalone output plus `static` and `public`. Its native binaries are
swapped for linux-arm64-musl, the image platform, and any `.node` or `.so` it cannot place fails the
bundle. Each Dockerfile only copies that directory onto `node:24-alpine`, and `docker:build` depends
on `bundle`. The scripts are in [tools/app-artifact/](tools/app-artifact/).

CI runs `nx affected -t smoke-artifact`, which bundles for the host instead, boots the server from
the artifact with the e2e fixture data and requests a page and an API route. A workspace dependency
the build cannot resolve, or a runtime file the trace missed, fails there rather than in the
release image build on `main`.

## Common Workflows

### Adding Lit Component to rainforest-ui

1. Create `libs/rainforest-ui/src/lit/<category>/<component-name>.ts`
2. Export from `libs/rainforest-ui/src/index.ts` if needed for barrel exports
3. Write stories in `libs/rainforest-ui/stories/<component-name>.stories.ts`
4. Component automatically exposed for deep imports via glob config

### Using rainforest-ui Components

```typescript
// Side-effect import (registers web component)
import '@rainforest-dev/rainforest-ui/lit/design-system/colors';

// Function import
import { sourceColorFromImageBytes } from '@rainforest-dev/rainforest-ui';
```

### Debugging Build Issues

```bash
pnpm nx graph              # Check dependency relationships
pnpm nx sync               # Fix TypeScript project references
pnpm nx reset              # Clear Nx cache
```

### A green `astro build` says nothing about `astro dev`

For `personal-website`, the two pipelines diverge enough that each has shipped a break the other
could not see. Both times the build was verified and correct, and dev was unusable:

- **React Fast Refresh leaking into Vue SFCs** — every page died with `$RefreshSig$ is not defined`
  in dev; production strips Fast Refresh, so the build never noticed.
- **`import 'katex/dist/katex.min.css'` in a layout** — SSR externalises bare specifiers to Node,
  which has no `.css` loader, so dev threw `ERR_UNKNOWN_FILE_EXTENSION` on every page while the
  build emitted a correct fingerprinted stylesheet.

Both fixes live in `apps/personal-website/astro.config.mjs` (`vite.plugins` and
`vite.resolve.noExternal`) with the full reasoning inline.

**So: after changing `astro.config.mjs`, a layout, or anything imported by one, load a page from a
running `pnpm nx dev personal-website` before calling it verified.** Checking the built output —
however carefully — cannot catch this class of bug.

## Package Manager

**MUST use pnpm@11.7.0** - specified in package.json `packageManager` field. Commands:

```bash
pnpm install          # Install dependencies
pnpm add <pkg>        # Add dependency (use -w for workspace root)
```
