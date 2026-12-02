import { GoogleGenAI, ThinkingLevel } from '@google/genai';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in server environment variables.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export const ALLOWED_GEMINI_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
] as const;

export type AllowedGeminiModel = (typeof ALLOWED_GEMINI_MODELS)[number];

export function resolveSafeGeminiModel(requested?: string | null): AllowedGeminiModel {
  if (requested && (ALLOWED_GEMINI_MODELS as readonly string[]).includes(requested)) {
    return requested as AllowedGeminiModel;
  }
  return 'gemini-4-hydrogen';
}

export async function generateAiReply(params: {
  prompt: string;
  systemInstruction?: string;
  tone?: string;
  model?: string | null;
}): Promise<{ text: string; model: string }> {
  const ai = getAiClient();
  const model = resolveSafeGeminiModel(params.model);
  const toneGuide = params.tone
    ? `Adopt a ${params.tone} tone. Keep responses clear, accurate, and formatted cleanly for Discord.`
    : 'Keep responses clear, accurate, and concise.';
  const instruction = params.systemInstruction
    ? `${params.systemInstruction}\n\n${toneGuide}`
    : `You are SAJILO, an All-in-One Discord Bot assistant.\n\n${toneGuide}`;

  const response = await ai.models.generateContent({
    model,
    contents: params.prompt,
    config: {
      systemInstruction: instruction,
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
      },
    },
  });

  const text = (response.text ?? '').trim();
  if (!text) {
    throw new Error('Empty response returned from Gemini API.');
  }
  return { text, model };
}
