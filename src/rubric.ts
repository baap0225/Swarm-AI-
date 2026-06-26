import type { OpenMultiAgent, AgentConfig } from '@jackchen_me/open-multi-agent';

export interface RubricGraderOptions {
  model?: string;
  systemPrompt?: string;
  tools?: string[];
  maxIterations?: number;
}

export interface RubricGraderResult {
  success: boolean;
  output: string;
  tokenUsage: { input_tokens: number; output_tokens: number };
  iterations: number;
}

/**
 * Middleware that defines the grader configuration for Rubric evaluation.
 */
export class RubricMiddleware {
  model: string;
  systemPrompt: string;
  tools: string[];
  maxIterations: number;

  constructor(options?: {
    model?: string;
    systemPrompt?: string;
    tools?: string[];
    maxIterations?: number;
  }) {
    this.model = options?.model ?? 'deepseek/deepseek-chat';
    this.systemPrompt = options?.systemPrompt ?? 'You are a code reviewer grading generated code against a rubric.';
    this.tools = options?.tools ?? ['file_read'];
    this.maxIterations = options?.maxIterations ?? 5;
  }
}

/**
 * DeepAgent wraps a standard AgentConfig and applies RubricMiddleware loops at execution time.
 */
export class DeepAgent {
  private orchestrator: OpenMultiAgent;
  private config: AgentConfig;
  private middleware: RubricMiddleware[];

  constructor(orchestrator: OpenMultiAgent, config: AgentConfig, middleware: RubricMiddleware[] = []) {
    this.orchestrator = orchestrator;
    this.config = config;
    this.middleware = middleware;
  }

  /**
   * Invokes the agent. If rubric is provided, runs the self-correcting rubric grader loop.
   */
  async invoke(params: { goal?: string; messages?: any[]; rubric?: string }): Promise<{ success: boolean; output: string; iterations: number }> {
    const goal = params.goal ?? (params.messages?.[params.messages.length - 1]?.content || '');
    const rubric = params.rubric;

    const rubricMiddleware = this.middleware.find(m => m instanceof RubricMiddleware);
    
    if (!rubric || !rubricMiddleware) {
      // No rubric or no middleware attached, execute normally in 1 turn
      const result = await this.orchestrator.runAgent(this.config, goal);
      return { success: result.success, output: result.output, iterations: 1 };
    }

    const result = await runAgentWithRubric(
      this.orchestrator,
      this.config,
      goal,
      rubric,
      {
        model: rubricMiddleware.model,
        systemPrompt: rubricMiddleware.systemPrompt,
        tools: rubricMiddleware.tools,
        maxIterations: rubricMiddleware.maxIterations
      }
    );

    return {
      success: result.success,
      output: result.output,
      iterations: result.iterations
    };
  }
}

/**
 * Executes the core self-grading loop:
 * Base Agent runs -> Grader Agent evaluates -> Feed back feedback -> Repeat.
 */
export async function runAgentWithRubric(
  orchestrator: OpenMultiAgent,
  agentConfig: AgentConfig,
  goal: string,
  rubric: string,
  options?: RubricGraderOptions
): Promise<RubricGraderResult> {
  const maxIterations = options?.maxIterations ?? 3;
  const graderModel = options?.model ?? 'deepseek/deepseek-chat';
  const graderTools = options?.tools ?? ['file_read'];
  const graderSystemPrompt = options?.systemPrompt ?? 'You are a code reviewer grading generated code against a rubric.';

  let lastOutput = '';
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  
  const conversationHistory: string[] = [];

  for (let iteration = 1; iteration <= maxIterations; iteration++) {
    console.log(`\n🔍 [Rubric Loop] Base Agent: Attempt ${iteration}/${maxIterations}...`);

    const prompt = iteration === 1 
      ? goal 
      : `${goal}\n\n⚠️ Previous attempts did not fully satisfy the rubric. Review the feedback below and fix your work:\n\n${conversationHistory.join('\n\n')}`;

    const agentResult = await orchestrator.runAgent(agentConfig, prompt);
    lastOutput = agentResult.output;
    totalInputTokens += agentResult.tokenUsage.input_tokens;
    totalOutputTokens += agentResult.tokenUsage.output_tokens;

    conversationHistory.push(`[Attempt ${iteration} Output]:\n${lastOutput}`);

    console.log(`🔍 [Rubric Loop] Grader: Reviewing attempt ${iteration} against rubric...`);
    const graderPrompt = `Original Goal: "${goal}"
Rubric Checklist:
${rubric}

Base Agent Output:
"${lastOutput}"

Please evaluate whether the output completely satisfies all items in the rubric.
Return a JSON object in this format (no other text, just raw JSON):
{
  "passed": boolean,
  "feedback": "Detailed feedback indicating exactly what passed and what failed, with specific instructions on how to fix failing items."
}`;

    const graderResult = await orchestrator.runAgent(
      {
        name: 'grader',
        model: graderModel,
        provider: 'openai',
        baseURL: 'https://openrouter.ai/api/v1',
        apiKey: process.env.OPENROUTER_API_KEY!,
        systemPrompt: graderSystemPrompt,
        tools: graderTools,
        temperature: 0.1,
      },
      graderPrompt
    );

    totalInputTokens += graderResult.tokenUsage.input_tokens;
    totalOutputTokens += graderResult.tokenUsage.output_tokens;

    const jsonText = graderResult.output.match(/\{[\s\S]*?\}/)?.[0] || '{}';
    let parsed: { passed: boolean; feedback: string };
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      parsed = { passed: false, feedback: graderResult.output };
    }

    console.log(`📊 [Rubric Loop] Grader Verdict (Attempt ${iteration}): ${parsed.passed ? '✅ PASSED' : '❌ FAILED'}`);
    console.log(`💬 Feedback: ${parsed.feedback}`);

    if (parsed.passed) {
      return {
        success: true,
        output: lastOutput,
        tokenUsage: { input_tokens: totalInputTokens, output_tokens: totalOutputTokens },
        iterations: iteration
      };
    }

    conversationHistory.push(`[Grader Feedback for Attempt ${iteration}]:\n${parsed.feedback}`);
  }

  // If we reach here, we hit max iterations without passing
  console.log(`⚠️ [Rubric Loop] Failed to satisfy the rubric after ${maxIterations} iterations.`);
  return {
    success: false,
    output: lastOutput,
    tokenUsage: { input_tokens: totalInputTokens, output_tokens: totalOutputTokens },
    iterations: maxIterations
  };
}

/**
 * Helper to parse and extract rubric strings from user input.
 * Looks for case-insensitive "Rubric:" blocks at the end of the text.
 */
export function extractRubric(goal: string): { goalWithoutRubric: string; rubric?: string } {
  const match = goal.match(/([\s\S]*?)(?:\r?\n|(?<=\s))(?:[Rr]ubric):([\s\S]*)/i);
  if (match) {
    return {
      goalWithoutRubric: match[1].trim(),
      rubric: match[2].trim(),
    };
  }
  return { goalWithoutRubric: goal };
}

/**
 * Determines whether a goal requires the UI/UX Designer agent.
 */
export function shouldIncludeDesigner(goal: string): boolean {
  const uiKeywords = /\b(ui|ux|css|html|web|page|style|clone|frontend|interface|dashboard|app|visual|responsive)\b/i;
  return uiKeywords.test(goal);
}

/**
 * Determines whether a goal requires the Tester QA agent.
 */
export function shouldIncludeTester(goal: string): boolean {
  const testKeywords = /\b(test|jest|spec|assert|verify|unit|test-driven|correctness|vitest|mocha|cypress|playwright)\b/i;
  return testKeywords.test(goal);
}
