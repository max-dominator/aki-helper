# Aki Helper

Aki Helper turns vague client requests (chats, emails, DMs) into structured, editable briefs. It separates **confirmed facts**, **unclear wording**, and **missing decisions**, quotes source phrases verbatim, builds an editable deliverables checklist, and drafts client questions you can copy or share.

## How It Works

- **Local analysis (default):** Rule-based extraction runs entirely in the browser with no external calls or API key.
- **Optional Gemini mode:** Switch to **Gemini** (`gemini-3.5-flash-lite` via Google's Interactions API `/v1beta/interactions`, or `gemini-3.6-flash`) in the composer or **Settings**. Set `VITE_GEMINI_API_KEY` in `.env.local` (see [`.env.example`](.env.example)) or enter a key in Settings.
- **Quote verification:** Every quote returned by either engine is checked against the pasted source text (`src/engine/spanVerifier.ts`); unverified claims are held back rather than shown as confirmed.
- **Client follow-up loop:** Append client replies or record inline answers to questions, track brief history in `localStorage`, and export Markdown or share directly on mobile.
- **PWA support:** Installable web manifest, offline service worker, Light/Dark themes, optional Web Audio cues with haptics, and a toggleable Three.js desk preview.

## Stack

- React 19, TypeScript, Vite 8, Tailwind CSS v4
- Three.js (GLSL backdrop and desk preview), Framer Motion, Lucide Icons, Web Audio API
- Optional Google Gemini Interactions API (bring your own key)

## Run Locally

```bash
npm install
npm run dev
```

Build and preview:

```bash
npm run build
npm run preview
```
