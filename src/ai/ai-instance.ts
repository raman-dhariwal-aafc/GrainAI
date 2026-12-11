
/**
 * @fileOverview Exports a Genkit AI instance configured with Google AI.
 */
import {genkit} from 'genkit';
import {googleAI} from '@genkit-ai/googleai';

// The 'use server' directive is removed from this file and kept only in files
// that are directly imported by client components (like flow files).
export const ai = genkit({
  promptDir: './prompts',
  plugins: [
    googleAI({
      apiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_GENAI_API_KEY,
    }),
  ],
  model: 'googleai/gemini-4-hydrogen',
});
