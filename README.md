<div align="center">

<img src="./public/icon.svg" alt="Minda logo" width="64" height="64" />

# Minda
<img width="1837" height="945" alt="image" src="https://github.com/user-attachments/assets/62fcab4a-bd2c-4977-a699-2fcb41b9d544" />

**A thoughtful AI chat workspace built for calm, focused conversations, code, and document analysis.**

Created by **Pacifique**

<p>
  <a href="#features"><img src="https://img.shields.io/badge/Next.js-15.5-1b1a18?style=flat-square&logo=next.js&logoColor=eceae4" alt="Next.js 15.5" /></a>
  <a href="#tech-stack"><img src="https://img.shields.io/badge/React-19-1b1a18?style=flat-square&logo=react&logoColor=c96d46" alt="React 19" /></a>
  <a href="#tech-stack"><img src="https://img.shields.io/badge/TypeScript-5-1b1a18?style=flat-square&logo=typescript&logoColor=c96d46" alt="TypeScript 5" /></a>
  <a href="#tech-stack"><img src="https://img.shields.io/badge/Tailwind_CSS-4-1b1a18?style=flat-square&logo=tailwindcss&logoColor=c96d46" alt="Tailwind CSS 4" /></a>
  <a href="#security"><img src="https://img.shields.io/badge/Firebase-Auth_%26_Firestore-1b1a18?style=flat-square&logo=firebase&logoColor=c96d46" alt="Firebase" /></a>
  <a href="#deploy-on-vercel"><img src="https://img.shields.io/badge/Deploy-Vercel-c96d46?style=flat-square&logo=vercel&logoColor=fffaf6" alt="Deploy on Vercel" /></a>
</p>

[Features](#features) · [Quick Start](#quick-start) · [How It Works](#how-it-works) · [Deploy on Vercel](#deploy-on-vercel) · [FAQ](#faq)

</div>

---

> [!TIP]
> **Visiting this repository?** Use the quick links above or click any expandable section (`▸`) below to explore setup instructions, supported file types, and architecture details at your own pace.

## Features

| Feature | What it does |
| :--- | :--- |
| **Calm Dark Workspace** | Charcoal editorial interface paired with *Source Serif 4* headings, *Plus Jakarta Sans* prose, and warm terracotta accents. |
| **Real-Time Streaming Chat** | Smooth live typing flow with automatic retry on transient gateway errors and seamless, flicker-free message completion. |
| **Rich Markdown & Code Blocks** | Renders headings, **bold**, *italics*, lists, tables, links, and fenced code blocks with preserved indentation, language-specific syntax coloring, and one-click **Copy** buttons. |
| **Document & Image Analysis** | Upload PDFs, images, or text/code files via the **Attach** button, **drag-and-drop**, or **clipboard image paste** right inside the composer. |
| **Saved Conversation History** | Real-time Firestore sync with a collapsible sidebar, live chat search, Recent / A–Z sorting, inline rename, and safe two-step delete. |
| **Google Sign-In & Privacy** | Owner-scoped Firebase Authentication and Firestore security rules keep every user's conversations private to their account. |

---

## Supported File Uploads

<details>
<summary><strong>▸ Click to view accepted formats and size limits</strong></summary>

<br />

You can attach up to **4 files per message**:

| Category | Formats | Size Limit |
| :--- | :--- | :--- |
| **Documents** | `.pdf` | `3 MB` per file |
| **Images** | `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif` | `3 MB` per file |
| **Text & Code** | `.txt`, `.md`, `.csv`, `.tsv`, `.json`, `.xml`, `.html`, `.css`, `.js`, `.jsx`, `.ts`, `.tsx`, `.py`, `.java`, `.c`, `.cpp`, `.cs`, `.go`, `.rs`, `.rb`, `.php`, `.sql`, `.sh`, `.yaml`, `.yml`, `.toml`, `.log` | `200 KB` per file |

> File names are saved with your message in chat history while keeping uploaded contents out of public storage.

</details>

---

## How It Works

```mermaid
flowchart LR
    U[User Browser] -->|Google Sign-In & Chat Sync| FB[(Firebase Auth & Firestore)]
    U -->|POST /api/chat + attachments| API[Next.js App Router API]
    API -->|Server-only API Key| AI[AI Model Service]
    AI -->|SSE Stream / JSON Fallback| API
    API -->|Rich Markdown Reply| U
```

- All AI calls run **exclusively on the server** inside `app/api/chat/route.ts`.
- API credentials are never sent to the browser.
- Every conversation and message is validated by strict owner-only rules in `firestore.rules`.

---

## Quick Start

### 1. Prerequisites

- **Node.js** `20+` (recommended)
- **npm** `10+`
- A **Firebase** project with Google Authentication and Firestore enabled
- A server-side AI API key (`GEMINI_API_KEY`)

### 2. Install & Run Locally

```bash
# Clone the repository
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>

# Install dependencies
npm install

# Create your local environment file
cp .env.example .env.local

# Start the development server
npm run dev
```

Open **`http://localhost:3000`** in your browser.

<details>
<summary><strong>▸ Click to view environment variables</strong></summary>

<br />

Add this variable to `.env.local` (never commit `.env.local` to Git):

```env
GEMINI_API_KEY=your_api_key_here
```

| Variable | Required | Where it's used | Description |
| :--- | :---: | :--- | :--- |
| `GEMINI_API_KEY` | Yes | Server only (`app/api/chat/route.ts`) | Authenticates server-side requests for chat, streaming, and file analysis. |

</details>

### 3. Available Scripts

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Runs the Next.js development server on port `3000`. |
| `npm run build` | Creates an optimized production build. |
| `npm run start` | Runs the production server on port `3000`. |
| `npm run lint` | Runs ESLint checks (including Firestore security rules). |

---

## Project Structure

<details>
<summary><strong>▸ Click to expand repository map</strong></summary>

<br />

```text
├── app/
│   ├── api/chat/route.ts          # Server-side streaming chat & multimodal API
│   ├── auth/login/page.tsx        # Google sign-in page
│   ├── chat/
│   │   ├── loading.tsx            # Route loading screen
│   │   └── page.tsx               # Main chat route (Suspense wrapper)
│   ├── globals.css                # Theme tokens, scrollbars, syntax colors
│   ├── layout.tsx                 # Fonts, metadata, and dark root shell
│   └── page.tsx                   # Auth-aware landing redirect
├── components/
│   ├── chat-composer.tsx          # Auto-growing composer + upload/drop/paste
│   ├── chat-interface.tsx         # Live message lane, streaming & history sync
│   ├── chat-page-content.tsx      # Workspace layout & empty-state greeting
│   ├── chat-sidebar.tsx           # Collapsible sidebar, search, sort, rename/delete
│   ├── firestore-error-boundary.tsx
│   ├── markdown-content.tsx       # Safe GFM Markdown + highlighted code blocks
│   ├── message-bubble.tsx         # User bubbles & unboxed assistant prose
│   └── minda-logo.tsx             # Standalone terracotta "M" logo mark
├── lib/
│   └── attachments.ts             # File validation, readers & metadata helpers
├── public/
│   └── icon.svg                   # Minda favicon & README mark
├── firebase.ts                    # Firebase singleton init & helpers
├── firestore.rules                # Owner-scoped Firestore security rules
├── next.config.mjs                # Next.js configuration (Vercel + standalone)
└── vercel.json                    # Vercel npm install & build configuration
```

</details>

---

## Deploy on Vercel

> [!IMPORTANT]
> Make sure your repository uses `package-lock.json` and does **not** include an outdated `pnpm-lock.yaml` from an earlier template.

<details open>
<summary><strong>▸ Step-by-step deployment checklist</strong></summary>

<br />

- [ ] Push your latest code (including `vercel.json`, `package.json`, and `package-lock.json`) to GitHub.
- [ ] Import the repository in [Vercel](https://vercel.com/new) — Next.js is detected automatically (`npm install` / `npm run build`).
- [ ] In **Vercel → Project Settings → Environment Variables**, add `GEMINI_API_KEY` for **Production**, **Preview**, and **Development**.
- [ ] Trigger a deployment (or redeploy after adding environment variables).
- [ ] In **Firebase Console → Authentication → Settings → Authorized domains**, add your deployed Vercel domain (for example `your-app.vercel.app`, without `https://`).

</details>

---

## Security

- **Server-only secrets:** `GEMINI_API_KEY` is read strictly on the server inside `app/api/chat/route.ts`.
- **Input & file validation:** Request payloads, MIME types, file counts, and binary/text sizes are validated both client-side and server-side.
- **Safe Markdown rendering:** AI output renders through React components (`react-markdown` + `remark-gfm` + `rehype-highlight`) rather than raw HTML injection.
- **Firestore isolation:** Access rules in `firestore.rules` enforce owner-only reads and writes per authenticated user.

---

## Tech Stack

- **Framework:** Next.js 15.5 (App Router), React 19, TypeScript 5
- **Styling:** Tailwind CSS 4, Lucide Icons, *Source Serif 4* & *Plus Jakarta Sans*
- **Markdown & Code:** `react-markdown`, `remark-gfm`, `rehype-highlight`
- **Auth & Database:** Firebase Authentication (Google Sign-In) & Cloud Firestore
- **AI SDK:** `@google/genai` (server-side)

---

## FAQ

<details>
<summary><strong>▸ Why does my deployed site say <code>GEMINI_API_KEY is not configured</code>?</strong></summary>

<br />

Environment variables set locally or in another preview tool are not copied to Vercel automatically. Add `GEMINI_API_KEY` in **Vercel → Project Settings → Environment Variables** and redeploy.

</details>

<details>
<summary><strong>▸ Why does Google Sign-In fail with <code>auth/unauthorized-domain</code>?</strong></summary>

<br />

Add your exact live hostname (without `https://` or a trailing slash) inside **Firebase Console → Authentication → Settings → Authorized domains**.

</details>

<details>
<summary><strong>▸ Why did Vercel fail with <code>ERR_PNPM_OUTDATED_LOCKFILE</code>?</strong></summary>

<br />

An old `pnpm-lock.yaml` in your GitHub repository can override `npm`. Delete `pnpm-lock.yaml` from the repo root, keep `package-lock.json` and `vercel.json`, and ensure no custom Install Command overrides `npm install` in Vercel Project Settings.

</details>

<details>
<summary><strong>▸ Can I contribute or customize Minda?</strong></summary>

<br />

Yes! Fork the repository, create a feature branch, run `npm run lint && npm run build` to verify your changes, and open a pull request.

</details>

---

<div align="center">

Built with care by **Pacifique** · **Minda**

</div>
