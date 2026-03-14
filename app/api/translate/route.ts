import { NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';

const genai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function POST(req: Request) {
  try {
    const { texts } = await req.json();

    if (!texts || !Array.isArray(texts)) {
      return NextResponse.json(
        { error: 'A valid array of subtitle texts must be provided.' },
        { status: 400 }
      );
    }

    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY environment variable is not configured.' },
        { status: 500 }
      );
    }

    // Prepare a structured prompt using IDs to force the model to keep array length and order completely intact.
    const payload = texts.map((text: string, index: number) => ({ id: index, text }));
    const prompt = `
You are a professional Sinhala translator.
Translate the "text" field of the following JSON objects into modern, natural-sounding Sinhala.
You MUST return a JSON array of objects, keeping the exact same "id"s, but placing the Sinhala translation in the "text" field.
Do NOT add, remove, split, or combine lines. The output MUST be a valid JSON array of objects containing EXACTLY ${texts.length} items.
Do not wrap the translation in markdown blocks like \`\`\`json. Just return the JSON array.

Input:
${JSON.stringify(payload)}
`;

    // Attempt to use gemini-2.5-flash which is widely available and fast
    const response = await genai.models.generateContent({
      model: 'gemini-3.1-flash-lite-preview',
      contents: prompt,
      config: {
        temperature: 0.3, // Lower temperature for more accurate translation
        responseMimeType: "application/json",
      }
    });

    const responseText = response.text || "[]";

    // Safety check parsing
    let parsedData: any[] = [];
    try {
      parsedData = JSON.parse(responseText);
    } catch (parseError) {
      console.error("Failed to parse Gemini response:", responseText);
      // Fallback: try to strip markdown code blocks if the model ignored instructions
      const cleanedText = responseText.replace(/```json\n?|\n?```/g, "").trim();
      parsedData = JSON.parse(cleanedText);
    }

    // Extract text from the structured objects, robustly handling any missing or scrambled items based on their ID mapping.
    let translatedTexts: string[] = [];
    if (Array.isArray(parsedData)) {
      translatedTexts = [];
      for (let i = 0; i < texts.length; i++) {
        const correspondingItem = parsedData.find((item: any) => item && item.id === i);
        translatedTexts.push(correspondingItem?.text || texts[i]); // Fallback to original text if missing
      }
    }

    if (!Array.isArray(translatedTexts) || translatedTexts.length !== texts.length) {
      console.error("Mismatched array length:", { original: texts.length, translated: translatedTexts?.length });
      return NextResponse.json(
        { error: `Translation failed. The model returned an incorrectly formatted response. Expected ${texts.length}, got ${translatedTexts?.length || 0}`, partial: translatedTexts, responseText },
        { status: 500 }
      );
    }

    return NextResponse.json({ translations: translatedTexts });
  } catch (error: any) {
    console.error('Translation error:', error);
    return NextResponse.json(
      { error: error.message || 'An error occurred during translation' },
      { status: 500 }
    );
  }
}
