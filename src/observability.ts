import { Client } from 'langsmith';
import { existsSync, mkdirSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

// Token cost rates per 1M tokens
const MODEL_PRICES: Record<string, { prompt: number; completion: number }> = {
  'deepseek/deepseek-chat': { prompt: 0.14 / 1_000_000, completion: 0.28 / 1_000_000 },
  'google/gemini-2.5-flash': { prompt: 0.075 / 1_000_000, completion: 0.30 / 1_000_000 },
  'google/gemini-2.5-flash:online': { prompt: 0.075 / 1_000_000, completion: 0.30 / 1_000_000 },
  'google/gemini-2.5-pro': { prompt: 1.25 / 1_000_000, completion: 5.00 / 1_000_000 },
  'google/gemini-2.0-flash-exp': { prompt: 0.075 / 1_000_000, completion: 0.30 / 1_000_000 },
  'z-ai/glm-5.2': { prompt: 0.10 / 1_000_000, completion: 0.30 / 1_000_000 },
};

export function calculateCost(model: string, inputTokens: number, outputTokens: number): number {
  const m = model.toLowerCase();
  let promptRate = 0.15 / 1_000_000;
  let completionRate = 0.60 / 1_000_000;

  for (const [key, value] of Object.entries(MODEL_PRICES)) {
    if (m.includes(key)) {
      promptRate = value.prompt;
      completionRate = value.completion;
      break;
    }
  }

  return (inputTokens * promptRate) + (outputTokens * completionRate);
}

export interface TraceLog {
  timestamp: number;
  agent: string;
  model: string;
  phase: string;
  turn: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  prompt: any;
  response: any;
}

// In-memory trace store
export const sessionTraces: Record<string, TraceLog[]> = {};

let langsmithClient: Client | null = null;

// Initialize LangSmith client if API key is present
if (process.env.LANGSMITH_API_KEY || process.env.LANGCHAIN_API_KEY) {
  try {
    langsmithClient = new Client({
      apiKey: process.env.LANGSMITH_API_KEY || process.env.LANGCHAIN_API_KEY,
      apiUrl: process.env.LANGSMITH_ENDPOINT || 'https://api.smith.langchain.com',
    });
    console.log('✅ LangSmith Tracing Client Initialized');
  } catch (err: any) {
    console.error(`⚠️ Failed to initialize LangSmith client: ${err.message}`);
  }
} else {
  console.log('ℹ️ LangSmith API key not detected. Tracing to local files only.');
}

/**
 * Creates a root run in LangSmith for the active session.
 */
export async function startLangsmithSessionRun(sessionId: string, goal: string) {
  if (!langsmithClient) return;
  try {
    const projectName = process.env.LANGSMITH_PROJECT || 'agent-teams';
    await langsmithClient.createRun({
      id: sessionId,
      name: `Session Swarm Run`,
      run_type: 'chain',
      inputs: { goal },
      project_name: projectName,
      extra: {
        metadata: {
          session_id: sessionId,
        }
      }
    });
  } catch (err: any) {
    console.warn(`⚠️ Failed to create root run in LangSmith: ${err.message}`);
  }
}

/**
 * Ends the root run in LangSmith for the active session.
 */
export async function endLangsmithSessionRun(sessionId: string, output: string) {
  if (!langsmithClient) return;
  try {
    await langsmithClient.updateRun(sessionId, {
      outputs: { final_output: output },
      end_time: Date.now(),
    });
  } catch (err: any) {
    console.warn(`⚠️ Failed to end root run in LangSmith: ${err.message}`);
  }
}

/**
 * Formats LLM messages lists or text prompts into standard string format.
 */
function formatPromptInput(prompt: any): any {
  if (typeof prompt === 'string') {
    return { text: prompt };
  }
  if (Array.isArray(prompt)) {
    return {
      messages: prompt.map((msg: any) => {
        let content = '';
        if (typeof msg.content === 'string') {
          content = msg.content;
        } else if (Array.isArray(msg.content)) {
          content = msg.content
            .map((block: any) => {
              if (block.type === 'text') return block.text;
              if (block.type === 'tool_use') return `[Tool Use: ${block.name} id=${block.id} input=${JSON.stringify(block.input)}]`;
              if (block.type === 'tool_result') return `[Tool Result: id=${block.tool_use_id} content=${block.content}]`;
              return `[Block: ${block.type}]`;
            })
            .join('\n');
        }
        return {
          role: msg.role,
          content,
        };
      })
    };
  }
  return { raw: prompt };
}

/**
 * Formats response blocks into standard string format.
 */
function formatResponseOutput(response: any): any {
  if (typeof response === 'string') {
    return { text: response };
  }
  if (Array.isArray(response)) {
    let text = '';
    const toolCalls: any[] = [];
    response.forEach((block: any) => {
      if (block.type === 'text') {
        text += block.text;
      } else if (block.type === 'tool_use') {
        toolCalls.push({
          id: block.id,
          name: block.name,
          input: block.input,
        });
      }
    });
    return { text, tool_calls: toolCalls.length > 0 ? toolCalls : undefined };
  }
  return { raw: response };
}

/**
 * Logs a trace event to:
 * 1. In-memory store
 * 2. Local JSON files
 * 3. LangSmith
 */
export async function logTrace(sessionId: string, event: any) {
  if (event.type !== 'llm_call') return null;

  const cost = calculateCost(event.model, event.tokens.input_tokens, event.tokens.output_tokens);

  const traceLog: TraceLog = {
    timestamp: event.endMs || Date.now(),
    agent: event.agent,
    model: event.model,
    phase: event.phase || 'turn',
    turn: event.turn,
    inputTokens: event.tokens.input_tokens,
    outputTokens: event.tokens.output_tokens,
    costUsd: parseFloat(cost.toFixed(6)),
    latencyMs: event.durationMs,
    prompt: event.prompt,
    response: event.response,
  };

  // 1. Save to in-memory store
  if (!sessionTraces[sessionId]) {
    sessionTraces[sessionId] = [];
  }
  sessionTraces[sessionId].push(traceLog);

  // 2. Save to local .traces directory
  try {
    const tracesDir = join(process.cwd(), '.traces');
    if (!existsSync(tracesDir)) {
      mkdirSync(tracesDir, { recursive: true });
    }
    const traceFilePath = join(tracesDir, `${sessionId}.json`);
    let currentLogs: TraceLog[] = [];
    if (existsSync(traceFilePath)) {
      const raw = await readFile(traceFilePath, 'utf8');
      currentLogs = JSON.parse(raw);
    }
    currentLogs.push(traceLog);
    await writeFile(traceFilePath, JSON.stringify(currentLogs, null, 2), 'utf8');
  } catch (err: any) {
    console.warn(`⚠️ Failed to write local trace file: ${err.message}`);
  }

  // 3. Post to LangSmith
  if (langsmithClient) {
    try {
      const childRunId = randomUUID();
      const projectName = process.env.LANGSMITH_PROJECT || 'agent-teams';
      
      const formattedInput = formatPromptInput(event.prompt);
      const formattedOutput = formatResponseOutput(event.response);

      await langsmithClient.createRun({
        id: childRunId,
        name: `${event.agent} (${event.phase || 'turn'})`,
        run_type: 'llm',
        inputs: formattedInput,
        outputs: formattedOutput,
        start_time: event.startMs,
        end_time: event.endMs,
        parent_run_id: sessionId,
        project_name: projectName,
        extra: {
          metadata: {
            session_id: sessionId,
            task_id: event.taskId,
            run_id: event.runId,
            model: event.model,
            turn: event.turn,
            phase: event.phase,
          },
          response_metadata: {
            token_usage: event.tokens,
            cost_usd: traceLog.costUsd,
            latency_ms: event.durationMs,
          }
        }
      });
    } catch (err: any) {
      console.warn(`⚠️ Failed to post child run to LangSmith: ${err.message}`);
    }
  }

  return traceLog;
}
