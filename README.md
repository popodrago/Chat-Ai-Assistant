# AI Chat Assistant

Intelligent conversations powered by Gemini AI and Firebase Firestore.

## Local Development

```bash
npm install
npm run dev
```

Create a `.env.local` file with:

```bash
GEMINI_API_KEY=your_gemini_api_key
```

## Deploy on Vercel

1. Push this repository to GitHub and import it in [Vercel](https://vercel.com/new).
2. Vercel detects Next.js automatically (framework: `nextjs`).
3. In **Project Settings → Environment Variables**, add:
   - `GEMINI_API_KEY` — your Gemini API key (server-side only).
4. Deploy the project.
5. In the **Firebase Console** (`minda-9e84c`) under **Authentication → Settings → Authorized domains**, add your deployed Vercel domain (e.g. `your-app.vercel.app`) so Google sign-in works.
