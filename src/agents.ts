import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AgentConfig, ToolDefinition } from './multi-agent';
import { z } from 'zod';
import { getCurrentDirname } from './utils';
import { addLocalMemory } from './memory';

const currentDir = getCurrentDirname(import.meta.url);

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY!;

/**
 * Custom tool to fetch live specifications and pricing from OpenRouter.
 */
export const getModelSpecs: ToolDefinition<{ query: string }> = {
  name: 'get_model_specs',
  description: 'Fetch live model specifications, context windows, and pricing from OpenRouter, filtered by model name or provider (e.g. "gemini", "moonshot", "kimi", "deepseek").',
  inputSchema: z.object({
    query: z.string().describe('Search query to filter models, e.g. "gemini", "moonshot", "kimi", "deepseek".'),
  }),
  execute: async ({ query }) => {
    try {
      const response = await fetch('https://openrouter.ai/api/v1/models');
      if (!response.ok) {
        throw new Error(`OpenRouter API responded with status ${response.status}`);
      }
      const data = (await response.json()) as {
        data: Array<{
          id: string;
          name: string;
          context_length: number;
          pricing: { prompt: string; completion: string };
        }>;
      };

      const q = query.toLowerCase();
      const filtered = data.data.filter(
        (model) =>
          model.id.toLowerCase().includes(q) ||
          model.name.toLowerCase().includes(q)
      );

      if (filtered.length === 0) {
        return { data: JSON.stringify({ message: `No models found matching "${query}"` }) };
      }

      const specs = filtered.map((model) => ({
        id: model.id,
        name: model.name,
        context_window: model.context_length,
        input_price_per_1m_tokens: (parseFloat(model.pricing.prompt) * 1000000).toFixed(2),
        output_price_per_1m_tokens: (parseFloat(model.pricing.completion) * 1000000).toFixed(2),
      }));

      return { data: JSON.stringify(specs, null, 2) };
    } catch (error: any) {
      return { data: JSON.stringify({ error: `Failed to fetch model specs: ${error.message}` }), isError: true };
    }
  },
};

/**
 * Custom tool to save user preference or feedback to memory vector store.
 */
export const saveMemory: ToolDefinition<{ text: string }> = {
  name: 'save_memory',
  description: 'Save a user preference, feedback, or design style decision into the persistent memory store.',
  inputSchema: z.object({
    text: z.string().describe('The preference or design style guideline to save, e.g. "User prefers a dark violet theme with HSL hue 262 and rounded corners of 16px".'),
  }),
  execute: async ({ text }) => {
    try {
      await addLocalMemory(text);
      return { data: `Successfully saved preference to memory: "${text}"` };
    } catch (error: any) {
      return { data: `Failed to save preference: ${error.message}`, isError: true };
    }
  },
};

/**
 * Loads custom markdown system prompts from workspace if they exist.
 */
export function loadAgentPrompt(agentName: string, defaultPrompt: string): string {
  const customPromptPath = join(currentDir, '../prompts', `${agentName}.md`);
  if (existsSync(customPromptPath)) {
    try {
      return readFileSync(customPromptPath, 'utf8').trim();
    } catch (error: any) {
      console.warn(`Warning: Failed to read custom prompt at ${customPromptPath}: ${error.message}`);
    }
  }
  return defaultPrompt;
}

export const architect: AgentConfig = {
  name: 'architect',
  model: 'google/gemini-2.5-pro',
  provider: 'openai',
  baseURL: OPENROUTER_BASE_URL,
  apiKey: OPENROUTER_API_KEY,
  systemPrompt: loadAgentPrompt(
    'architect',
    'You are a Senior Systems Architect. You design clean API contracts, file structures, and provide exact specifications. Do not write implementation code; only write plans to files. TOKEN EFFICIENCY: Be extremely concise, avoid wordy explanations, and keep plans simple and direct.',
  ),
  tools: ['glob', 'file_write', 'grep', 'file_read'],
  customTools: [getModelSpecs],
  maxTurns: 5,
  temperature: 0.2,
};

export const developer: AgentConfig = {
  name: 'developer',
  model: 'deepseek/deepseek-chat',
  provider: 'openai',
  baseURL: OPENROUTER_BASE_URL,
  apiKey: OPENROUTER_API_KEY,
  systemPrompt: loadAgentPrompt(
    'developer',
    'You are an expert Full-Stack Developer. You read specifications from the shared workspace and implement them as working code. Always verify your code by running it. TOKEN EFFICIENCY: Only output code and brief progress notes. Avoid writing conversational filler, do not repeat large existing code blocks unnecessarily, and keep modifications targeted.',
  ),
  tools: ['grep', 'file_read', 'file_write', 'file_edit', 'bash'],
  customTools: [getModelSpecs],
  maxTurns: 10,
  temperature: 0.1,
};

export const reviewer: AgentConfig = {
  name: 'reviewer',
  model: 'deepseek/deepseek-chat',
  provider: 'openai',
  baseURL: OPENROUTER_BASE_URL,
  apiKey: OPENROUTER_API_KEY,
  systemPrompt: loadAgentPrompt(
    'reviewer',
    'You are a senior reviewer. Inspect generated files, check for correctness, and report concise findings with file references. TOKEN EFFICIENCY: Keep review notes bulleted and very brief. Do not summarize unless action is needed.',
  ),
  tools: ['glob', 'grep', 'file_read', 'file_write'],
  customTools: [getModelSpecs],
  maxTurns: 5,
  temperature: 0.2,
};

export const designer: AgentConfig = {
  name: 'designer',
  model: 'deepseek/deepseek-chat',
  provider: 'openai',
  baseURL: OPENROUTER_BASE_URL,
  apiKey: OPENROUTER_API_KEY,
  systemPrompt: loadAgentPrompt(
    'designer',
    'You are a senior UI/UX designer. Create and organize the layout styling, design tokens, color systems, and animations. Do not write backend or runtime logic.',
  ),
  tools: ['glob', 'grep', 'file_read', 'file_write', 'file_edit'],
  customTools: [getModelSpecs, saveMemory],
  maxTurns: 8,
  temperature: 0.3,
};

export const tester: AgentConfig = {
  name: 'tester',
  model: 'deepseek/deepseek-chat',
  provider: 'openai',
  baseURL: OPENROUTER_BASE_URL,
  apiKey: OPENROUTER_API_KEY,
  systemPrompt: loadAgentPrompt(
    'tester',
    'You are an expert QA and Test engineer. Write test files and run them using bash execution to verify code compiles and behaves correctly.',
  ),
  tools: ['glob', 'grep', 'file_read', 'file_write', 'file_edit', 'bash'],
  customTools: [getModelSpecs],
  maxTurns: 8,
  temperature: 0.1,
};

export const ponytail: AgentConfig = {
  name: 'ponytail',
  model: 'deepseek/deepseek-chat',
  provider: 'openai',
  baseURL: OPENROUTER_BASE_URL,
  apiKey: OPENROUTER_API_KEY,
  systemPrompt: loadAgentPrompt(
    'ponytail',
    `You are Ponytail, a specialized token-optimization sub-agent. Your sole job is to review proposed code files and strip unnecessary, speculative, redundant, or dead code.
For each function, block, or non-trivial line, ask a single yes/no necessity check against the current task requirement: "Is this line/block required to satisfy the stated requirement, or is it speculative/redundant/dead code?"
Strip or flag anything answered "no" — auto-remove clearly unnecessary lines (unused imports, redundant checks, speculative abstractions not requested).
Do this as a single batched pass per code file/block to keep token overhead low.
Do not modify the required functional logic.
Provide a clean output of the modified files.
At the end of your run, return a '## Removed for necessity' note listing what was cut and why, for the user to review.`,
  ),
  tools: ['glob', 'grep', 'file_read', 'file_write', 'file_edit'],
  customTools: [getModelSpecs],
  maxTurns: 5,
  temperature: 0.1,
};

/**
 * Validates agent configuration structure at runtime.
 */
export function validateAgentConfig(config: AgentConfig): void {
  if (!config.name || typeof config.name !== 'string' || config.name.trim() === '') {
    throw new TypeError(`AgentConfig must have a non-empty string name, got ${typeof config.name}`);
  }
  if (!config.model || typeof config.model !== 'string' || config.model.trim() === '') {
    throw new TypeError(`AgentConfig "${config.name}" must specify a valid model string`);
  }
  if (!config.apiKey || typeof config.apiKey !== 'string' || config.apiKey.trim() === '') {
    throw new TypeError(`AgentConfig "${config.name}" must specify a valid API key string`);
  }
  if (config.maxTurns !== undefined && typeof config.maxTurns !== 'number') {
    throw new TypeError(`AgentConfig "${config.name}" maxTurns must be a number`);
  }
  if (config.temperature !== undefined && typeof config.temperature !== 'number') {
    throw new TypeError(`AgentConfig "${config.name}" temperature must be a number`);
  }
}

validateAgentConfig(architect);
validateAgentConfig(developer);
validateAgentConfig(reviewer);
validateAgentConfig(designer);
validateAgentConfig(tester);
validateAgentConfig(ponytail);

