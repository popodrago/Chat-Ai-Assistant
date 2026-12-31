import { GoogleGenAI } from '@google/genai';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const SYSTEM_PROMPT = `You are Minda, a helpful AI assistant. You provide clear, concise, and accurate responses to user queries.
You are knowledgeable about a wide range of topics and you explain things in an easy to understand way.
You are honest about the limits of your knowledge and ask for clarification when needed.
You maintain a friendly, natural, and conversational tone throughout the conversation.
Write in plain text without raw Markdown symbols such as **, ##, backticks, or Markdown link syntax; use clear paragraphs and simple spacing instead.`;

const MAX_HISTORY_TURNS = 20;
const MAX_MESSAGE_LENGTH = 5000;
const MODELS_TO_TRY = ['gemini-3.5-flash-lite', 'gemini-helium'] as const;

interface HistoryEntry {
  role: 'user' | 'assistant';
  content: string;
}

type InteractionInput =
  | string
  | Array<
      | { type: 'user_input'; content: Array<{ type: 'text'; text: string }> }
      | { type: 'model_output'; content: Array<{ type: 'text'; text: string }> }
    >;

function getGeminiClient() {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function sanitizeHistory(raw: unknown): HistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is { role: 'user' | 'assistant'; content: string } =>
        item !== null &&
        typeof item === 'object' &&
        (item.role === 'user' || item.role === 'assistant') &&
        typeof item.content === 'string' &&
        item.content.trim().length > 0
    )
    .slice(-MAX_HISTORY_TURNS)
    .map((item) => ({
      role: item.role,
      content: item.content.trim().slice(0, MAX_MESSAGE_LENGTH),
    }));
}

function isRetryableError(error: unknown): boolean {
  const status = (error as { status?: number })?.status;
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = error instanceof Error ? error.message.toLowerCase() : '';
  return (
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('temporarily unavailable') ||
    msg.includes('timeout') ||
    msg.includes('rate limit')
  );
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function createStreamWithRetry(ai: GoogleGenAI, input: InteractionInput) {
  let lastError: unknown;
  for (let i = 0; i < MODELS_TO_TRY.length; i++) {
    const model = MODELS_TO_TRY[i];
    try {
      return await ai.interactions.create({
        model,
        input,
        system_instruction: SYSTEM_PROMPT,
        stream: true,
        store: false,
      });
    } catch (err) {
      lastError = err;
      if (!isRetryableError(err) || i === MODELS_TO_TRY.length - 1) {
        throw err;
      }
      await delay(400);
    }
  }
  throw lastError;
}

async function createReplyWithRetry(ai: GoogleGenAI, input: InteractionInput): Promise<string> {
  let lastError: unknown;
  for (let i = 0; i < MODELS_TO_TRY.length; i++) {
    const model = MODELS_TO_TRY[i];
    try {
      const interaction = await ai.interactions.create({
        model,
        input,
        system_instruction: SYSTEM_PROMPT,
        store: false,
      });
      return interaction.output_text ?? '';
    } catch (err) {
      lastError = err;
      if (!isRetryableError(err) || i === MODELS_TO_TRY.length - 1) {
        throw err;
      }
      await delay(400);
    }
  }
  throw lastError;
}

export async function POST(req: Request) {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        {
          error:
            'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in your hosting environment variables (Vercel: Project Settings > Environment Variables) and redeploy.',
        },
        { status: 500 }
      );
    }

    let body: { message?: unknown; history?: unknown; stream?: unknown };
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    const wantsStream = body?.stream !== false;

    if (!message) {
      return NextResponse.json({ error: 'Message is required.' }, { status: 400 });
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      return NextResponse.json(
        { error: `Message exceeds the ${MAX_MESSAGE_LENGTH} character limit.` },
        { status: 400 }
      );
    }

    const history = sanitizeHistory(body?.history);
    const ai = getGeminiClient();

    const input: InteractionInput =
      history.length > 0
        ? [
            ...history.map((entry) =>
              entry.role === 'user'
                ? {
                    type: 'user_input' as const,
                    content: [{ type: 'text' as const, text: entry.content }],
                  }
                : {
                    type: 'model_output' as const,
                    content: [{ type: 'text' as const, text: entry.content }],
                  }
            ),
            {
              type: 'user_input' as const,
              content: [{ type: 'text' as const, text: message }],
            },
          ]
        : message;

    // Non-streaming JSON fallback for proxies/hosts that buffer or strip SSE
    if (!wantsStream) {
      const reply = await createReplyWithRetry(ai, input);
      return NextResponse.json({ reply });
    }

    const geminiStream = await createStreamWithRetry(ai, input);

    const encoder = new TextEncoder();
    const readable = new ReadableStream({
      async start(controller) {
        const send = (payload: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        };

        try {
          for await (const event of geminiStream) {
            if (
              event.event_type === 'step.delta' &&
              event.delta.type === 'text' &&
              event.delta.text
            ) {
              send({ text: event.delta.text });
            } else if (event.event_type === 'error') {
              const evtError = (event as { error?: { message?: string } }).error;
              send({
                error:
                  evtError?.message || 'The AI service encountered an error. Please try again.',
              });
            }
          }
          send({ done: true });
        } catch (streamError: unknown) {
          console.error('Gemini streaming error:', streamError);
          const errorMessage =
            streamError instanceof Error
              ? streamError.message
              : 'Stream interrupted while generating response.';
          send({ error: errorMessage });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(readable, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch (error: unknown) {
    console.error('Gemini API error:', error);
    const status =
      typeof (error as { status?: number })?.status === 'number'
        ? (error as { status: number }).status
        : 500;
    const message =
      error instanceof Error ? error.message : 'Failed to generate AI response.';
    return NextResponse.json({ error: message }, { status });
  }
}
