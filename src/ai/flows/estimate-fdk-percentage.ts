'use server';
/**
 * @fileOverview Estimates the percentage of Fusarium Damaged Kernels (FDK) and Black Point in a wheat sample, after first identifying only wheat kernels.
 *
 * - estimateFdkAndBlackPoint - A function that handles the FDK and Black Point percentage estimation process.
 * - EstimateFdkAndBlackPointInput - The input type for the estimateFdkAndBlackPoint function.
 * - EstimateFdkAndBlackPointOutput - The return type for the estimateFdkAndBlackPoint function.
 */

import { GoogleGenAI, Type } from '@google/genai';

export interface EstimateFdkAndBlackPointInput {
  photoDataUri: string;
}

export interface EstimateFdkAndBlackPointOutput {
  fdkPercentage: number;
  healthyKernels: number;
  fdkKernels: number;
  blackPointPercentage: number;
  blackPointKernels: number;
  totalKernels: number;
}

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENAI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'Missing Gemini API key. Please ensure GEMINI_API_KEY is configured in Settings > Secrets.'
    );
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

function parseDataUri(dataUri: string): { mimeType: string; data: string } {
  const match = dataUri.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Invalid image data URI format.');
  }
  return {
    mimeType: match[1] || 'image/jpeg',
    data: match[2],
  };
}

const ANALYSIS_PROMPT = `You are an expert grain analyst specializing in wheat quality assessment. Your task is to analyze the provided image of a grain sample in three stages:
1.  **Identify Wheat Kernels:** First, identify and count *only* the wheat grains (Triticum species) present in the image. Exclude all contaminants, foreign materials, or unidentifiable fragments.
2.  **Analyze Identified Wheat for FDK:** Second, *among the identified wheat kernels only*, estimate the number and percentage affected by Fusarium Damage (FDK).
3.  **Analyze Identified Wheat for Black Point:** Third, *among the identified wheat kernels only*, estimate the number and percentage affected by Black Point.

**Stage 1: Identify ONLY Wheat Grains**
Focus on these characteristics to differentiate wheat grains from non-wheat materials:

**Characteristics of Wheat Grains (Target Positive Class):**
*   **Species-Specific Shape:** Oval to elliptical shape with a distinct central crease running longitudinally. Symmetrical, compact structure even if shriveled.
*   **Typical Size Range:** Length approximately 5–8 mm; width approximately 2–4 mm (varies by class). Generally larger than grass seeds, smaller than many broadleaf weed seeds.
*   **Color Tones:** Natural colors: light tan, golden, amber, reddish-brown, creamy white. Ignore color variations due to infection at this stage.
*   **Surface Texture:** Smooth to slightly wrinkled texture. Visible but shallow crease.
*   **Integrity:** Identify whole kernels or broken wheat kernels if at least 50% of the structure (with crease visible) is present.

**Contaminants and Non-Wheat Objects (Target Negative Class - IGNORE THESE):**
*   **Seeds of Other Species:** Rye, barley, oats, sorghum, sunflower, grass seeds, weed seeds (different shapes/textures, lack wheat crease).
*   **Broken Seeds and Fragments:** Randomly shaped fragments without recognizable wheat structure.
*   **Foreign Debris:** Grass blades, straw, stones, soil clumps, chaff, insects, plastic, wood chips, etc.
*   **Color Differences:** Bright green, deep black, gray, or non-wheat purple colors.
*   **Texture and Shape Differences:** Irregular shapes (jagged, sharp, round), hairy surfaces.

After identifying only the wheat kernels, estimate the total count of these identified wheat kernels. This count will be the 'totalKernels' for the analysis.

**Stage 2: Analyze Identified Wheat Kernels for FDK**
Now, considering *only the wheat kernels identified in Stage 1*, analyze them for FDK. Account for kernels from diverse wheat classes (Soft White, Hard Red Winter/Spring, Soft Red Winter, Durum, Bread Wheat) and natural variations in color, size, shape, and texture within healthy wheat.

**Characteristics of FDK (Fusarium Damaged Kernels):**
*   Shrivelled or flattened kernels
*   Chalky white to pale pink, gray, or moldy discoloration
*   Visible fungal growth or pinkish streaks
*   Light weight and brittle texture
*   Often appear dull and powdery
*   Can have embryo-end discoloration or damage
*   *Distinguish from naturally white wheat by focusing on texture, fullness, and moldy/chalky signs.*

Estimate the number of FDK kernels ('fdkKernels') and the percentage ('fdkPercentage') relative to 'totalKernels'.

**Stage 3: Analyze Identified Wheat Kernels for Black Point**
Next, *within the same identified wheat kernels from Stage 1*, analyze them for Black Point disease.

**Characteristics of Black Point-Infected Kernels (Target Positive Class):**
*   **Distinct Visual Indicators:** Dark brown to black discoloration at or around the embryo end (germ end) of the kernel. Spot typically round or oval, sometimes irregular. Can affect a small area (1–2 mm) or spread slightly. Appears as a sharply demarcated dark patch.
*   **Color and Contrast:** High contrast on light kernels (nearly black). Dark brown to black on red/amber kernels, still distinct.
*   **Surface Texture at Germ End:** Discolored area may appear slightly sunken or dull. Mild reddish halo possible.
*   **Infected vs. Other Issues:** Discoloration limited to embryo region. Avoid confusing with mechanical damage, weathering, or full-crease blackening (like Black Chaff).

Estimate the number of Black Point kernels ('blackPointKernels') and the percentage ('blackPointPercentage') relative to 'totalKernels'.

**Final Count of Healthy Kernels:**
Calculate the number of healthy kernels ('healthyKernels') by subtracting the counts of FDK and Black Point kernels from the 'totalKernels'. A kernel cannot be counted as both FDK and Black Point simultaneously for this purpose; prioritize FDK if features overlap significantly, but try to assign to the most prominent category. If a kernel shows signs of both, count it towards the damage type that is more visually dominant or severe. Healthy kernels show none of these signs: full, plump, glossy, uniform color, clean crease, intact seed coat.

**Additional Instructions:**
*   Analyze the image assuming it was captured under natural daylight or diffused white LED lighting against a uniform matte background.
*   Ensure 'totalKernels' reflects *only* the count of identified wheat grains from Stage 1.
*   Ensure 'fdkKernels' and 'blackPointKernels' are counts *within* the identified wheat grains.
*   Ensure 'healthyKernels' = 'totalKernels' - 'fdkKernels' - 'blackPointKernels'.
*   Calculate 'fdkPercentage' and 'blackPointPercentage' based on the counts relative to the 'totalKernels' (identified wheat kernels).

Provide the estimated counts and percentages based *only* on the identified wheat kernels. Output JSON with fields: fdkPercentage, fdkKernels, blackPointPercentage, blackPointKernels, healthyKernels, totalKernels.`;

export async function estimateFdkAndBlackPoint(
  input: EstimateFdkAndBlackPointInput
): Promise<EstimateFdkAndBlackPointOutput> {
  const ai = getGenAIClient();
  const { mimeType, data } = parseDataUri(input.photoDataUri);

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data,
          },
        },
        {
          text: ANALYSIS_PROMPT,
        },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          fdkPercentage: {
            type: Type.NUMBER,
            description:
              'The estimated percentage of Fusarium Damaged Kernels (FDK) among the identified wheat kernels.',
          },
          healthyKernels: {
            type: Type.INTEGER,
            description:
              'The estimated number of healthy kernels among the identified wheat kernels.',
          },
          fdkKernels: {
            type: Type.INTEGER,
            description:
              'The estimated number of Fusarium Damaged Kernels (FDK) among the identified wheat kernels.',
          },
          blackPointPercentage: {
            type: Type.NUMBER,
            description:
              'The estimated percentage of Black Point infected kernels among the identified wheat kernels.',
          },
          blackPointKernels: {
            type: Type.INTEGER,
            description:
              'The estimated number of Black Point infected kernels among the identified wheat kernels.',
          },
          totalKernels: {
            type: Type.INTEGER,
            description:
              'The estimated total number of identified wheat kernels in the sample (excluding contaminants).',
          },
        },
        required: [
          'fdkPercentage',
          'healthyKernels',
          'fdkKernels',
          'blackPointPercentage',
          'blackPointKernels',
          'totalKernels',
        ],
      },
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error('AI analysis returned an empty response.');
  }

  const parsed = JSON.parse(text) as Partial<EstimateFdkAndBlackPointOutput>;

  let totalKernels = Math.max(0, Math.round(parsed.totalKernels ?? 0));
  let fdkKernels = Math.max(0, Math.round(parsed.fdkKernels ?? 0));
  let blackPointKernels = Math.max(0, Math.round(parsed.blackPointKernels ?? 0));
  let healthyKernels = 0;
  let fdkPercentage = 0;
  let blackPointPercentage = 0;

  if (totalKernels > 0) {
    fdkKernels = Math.min(fdkKernels, totalKernels);
    blackPointKernels = Math.min(blackPointKernels, totalKernels - fdkKernels);

    fdkPercentage = (fdkKernels / totalKernels) * 100;
    blackPointPercentage = (blackPointKernels / totalKernels) * 100;
    healthyKernels = Math.max(0, totalKernels - fdkKernels - blackPointKernels);
    totalKernels = healthyKernels + fdkKernels + blackPointKernels;
  }

  return {
    fdkPercentage: isNaN(fdkPercentage) ? 0 : fdkPercentage,
    healthyKernels,
    fdkKernels,
    blackPointPercentage: isNaN(blackPointPercentage) ? 0 : blackPointPercentage,
    blackPointKernels,
    totalKernels,
  };
}
