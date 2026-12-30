import { GoogleGenAI } from '@google/genai';
import { NextResponse } from 'next/server';

const SYSTEM_PROMPT = `You are a helpful AI assistant. You provide clear, concise, and accurate responses to user queries. 
You are knowledgeable about a wide range of topics and you explain things in an easy to understand way.
You are honest about the limits of your knowledge and ask for clarification when needed.
You maintain a friendly and professional tone throughout the conversation.`;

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
        { error: 'GEMINI_API_KEY is not configured on the server. Please check Settings > Secrets.' },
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

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input,
      system_instruction: SYSTEM_PROMPT,
      store: false,
    });

    const reply = interaction.output_text ?? '';
    return NextResponse.json({ reply });
  } catch (error: unknown) {
    console.error('Gemini API error:', error);
    const status = typeof (error as { status?: number })?.status === 'number'
      ? (error as { status: number }).status
      : 500;
    const message =
      error instanceof Error ? error.message : 'Failed to generate AI response.';
    return NextResponse.json({ error: message }, { status });
  }
}
