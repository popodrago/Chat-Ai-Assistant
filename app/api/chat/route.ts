import { GoogleGenAI } from '@google/genai';
import { NextResponse } from 'next/server';

const SYSTEM_PROMPT = `You are a helpful AI assistant. You provide clear, concise, and accurate responses to user queries.
You are knowledgeable about a wide range of topics and you explain things in an easy to understand way.
You are honest about the limits of your knowledge and ask for clarification when needed.
You maintain a friendly, natural, and conversational tone throughout the conversation.
Write in plain text without raw Markdown symbols such as **, ##, backticks, or Markdown link syntax; use clear paragraphs and simple spacing instead.`;

const MAX_HISTORY_TURNS = 20;
const MAX_MESSAGE_LENGTH = 5000;

interface HistoryEntry {
  role: 'user' | 'assistant';
  content: string;
}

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

export async function POST(req: Request) {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        {
          error:
            'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to enable AI responses.',
        },
        { status: 500 }
      );
    }

    const body = await req.json();
    const message = typeof body?.message === 'string' ? body.message.trim() : '';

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

    const input =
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

    const geminiStream = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input,
      system_instruction: SYSTEM_PROMPT,
      stream: true,
      store: false,
    });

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
