import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import { AI_RETRY_DEFAULT, type AiClientConfig } from "./types";

/** The provider SDKs with the organization's retry count: overload errors (429/5xx) are retried
 *  with exponential backoff before anyone sees them. */
const attempts = (config: AiClientConfig) => config.retryAttempts ?? AI_RETRY_DEFAULT;

export const anthropicClient = (config: AiClientConfig) =>
  new Anthropic({ apiKey: config.apiKey, maxRetries: attempts(config) - 1 });

export const openaiClient = (config: AiClientConfig) =>
  new OpenAI({ apiKey: config.apiKey, maxRetries: attempts(config) - 1 });

/** Unlike the other two, the Gemini SDK doesn't retry unless asked to. */
export const geminiClient = (config: AiClientConfig) =>
  new GoogleGenAI({
    apiKey: config.apiKey,
    httpOptions: {
      retryOptions: { attempts: attempts(config), initialDelay: 1, maxDelay: 8, httpStatusCodes: [408, 429, 500, 502, 503, 504] },
    },
  });
