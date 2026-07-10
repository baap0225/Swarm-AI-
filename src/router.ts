import type { AgentConfig, OpenMultiAgent } from './multi-agent';

export interface RoutingResult {
  needsSearch: boolean;
  needsLargeContext: boolean;
  isStandardTask: boolean;
  isInformational: boolean;
  isBusinessGoal: boolean;
  confidence: number;
}

async function defaultAskQuestion(question: string): Promise<string> {
  if (process.env.VIBE_IN_PROCESS === 'true' || !process.stdin.isTTY) {
    return '';
  }
  try {
    const readline = await import('node:readline/promises');
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      return await rl.question(question);
    } finally {
      rl.close();
    }
  } catch (error) {
    return '';
  }
}

function getRouteName(routing: RoutingResult): string {
  if (routing.isBusinessGoal) {
    return 'CEO';
  } else if (routing.isInformational) {
    return 'Single Agent';
  } else {
    return 'Dev Swarm';
  }
}

/**
 * Uses a fast LLM classification call to analyze the user goal and determine optimal routing.
 */
export async function determineModelRouting(
  orchestrator: OpenMultiAgent,
  goal: string,
  askQuestion?: (q: string) => Promise<string>
): Promise<RoutingResult> {
  const systemPrompt = `You are a model routing classifier. Analyze the user's goal and output a JSON object indicating its requirements.

Rules:
1. "needsSearch": Set to true if the query requires live web search/grounding, such as:
   - Specific questions about model APIs, model comparisons, model features, or pricing.
   - Recent technology news, latest software releases, or current documentation of very recent versions.
   - Any question about dynamic, real-time, or current state information.
2. "isStandardTask": Set to true if the query is about standard coding tasks, syntax, helper functions, classic algorithms, established libraries/frameworks, or stable tech concepts.
3. "needsLargeContext": Set to true if the query requires inspecting workspace files, repository structure, or complex system architecture design.
4. "isInformational": Set to true if the query is a question, explanation, or request for information that does NOT require modifying/creating files in the workspace.
5. "isBusinessGoal": Set to true if the query is a business, startup launch, go-to-market (GTM) strategy, marketing, financials planning, pricing model, operations roadmap, or company creation task.
6. "confidence": Set to a confidence score between 0.0 and 1.0 indicating how confident you are in this classification. If the query is ambiguous, contains mixed intents, is extremely brief, or is unclear, return a confidence score below 0.7.

Return JSON format:
{
  "needsSearch": boolean,
  "needsLargeContext": boolean,
  "isStandardTask": boolean,
  "isInformational": boolean,
  "isBusinessGoal": boolean,
  "confidence": number
}`;

  try {
    const result = await orchestrator.runAgent(
      {
        name: 'router',
        model: 'deepseek/deepseek-chat',
        provider: 'openai',
        baseURL: 'https://openrouter.ai/api/v1',
        apiKey: process.env.OPENROUTER_API_KEY!,
        systemPrompt,
        temperature: 0.1,
      },
      `Classify this goal: "${goal}"`
    );

    const jsonText = result.output.match(/\{[\s\S]*?\}/)?.[0] || '{}';
    const parsed = JSON.parse(jsonText);
    const routingResult: RoutingResult = {
      needsSearch: !!parsed.needsSearch,
      needsLargeContext: !!parsed.needsLargeContext,
      isStandardTask: !!parsed.isStandardTask,
      isInformational: !!parsed.isInformational,
      isBusinessGoal: !!parsed.isBusinessGoal,
      confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 1.0,
    };

    const originalConfidence = routingResult.confidence;

    if (originalConfidence < 0.7) {
      console.log(`[Clarification Agent] Low confidence detected: ${originalConfidence.toFixed(2)}. Invoking Clarification Agent...`);

      // 1. Generate a disambiguating question based on the goal
      const clarificationAgentResult = await orchestrator.runAgent(
        {
          name: 'Clarification Agent',
          model: 'deepseek/deepseek-chat',
          provider: 'openai',
          baseURL: 'https://openrouter.ai/api/v1',
          apiKey: process.env.OPENROUTER_API_KEY!,
          systemPrompt: `You are a Clarification Agent. The user provided an ambiguous goal: "${goal}".
Based on this goal, write one short, clear, and context-specific disambiguating question to ask the user.
For example, ask: "Is this a coding task, a business/strategy task, or a quick info lookup?" or a similar question suited to the goal.
Keep the question concise (under 25 words) and do not return any other text, markdown, or conversational filler.`,
          temperature: 0.2,
        },
        `Generate a clarification question for this goal: "${goal}"`
      );

      const questionText = clarificationAgentResult.output.trim();

      // 2. Ask the user
      let userReply = '';
      if (askQuestion) {
        userReply = await askQuestion(questionText);
      } else {
        if (process.env.VIBE_IN_PROCESS === 'true' || !process.stdin.isTTY) {
          console.log(`[Clarification Agent] Question: "${questionText}"`);
          console.log(`[Clarification Agent] Non-interactive environment. Cannot prompt user. Falling back to original routing.`);
        } else {
          userReply = await defaultAskQuestion(`\n❓ ${questionText}\n👤 You > `);
        }
      }

      userReply = (userReply || '').trim();

      if (userReply && userReply.toLowerCase() !== 'fallback') {
        console.log(`[Clarification Agent] User clarified: "${userReply}". Re-routing...`);
        // 3. Re-classify based on reply
        const reClassifiedResult = await orchestrator.runAgent(
          {
            name: 'router',
            model: 'deepseek/deepseek-chat',
            provider: 'openai',
            baseURL: 'https://openrouter.ai/api/v1',
            apiKey: process.env.OPENROUTER_API_KEY!,
            systemPrompt,
            temperature: 0.1,
          },
          `Classify this goal: "${goal}"\nUser clarification: "${userReply}"`
        );

        const reClassifiedJsonText = reClassifiedResult.output.match(/\{[\s\S]*?\}/)?.[0] || '{}';
        const reClassifiedParsed = JSON.parse(reClassifiedJsonText);
        const finalRoutingResult: RoutingResult = {
          needsSearch: !!reClassifiedParsed.needsSearch,
          needsLargeContext: !!reClassifiedParsed.needsLargeContext,
          isStandardTask: !!reClassifiedParsed.isStandardTask,
          isInformational: !!reClassifiedParsed.isInformational,
          isBusinessGoal: !!reClassifiedParsed.isBusinessGoal,
          confidence: typeof reClassifiedParsed.confidence === 'number' ? reClassifiedParsed.confidence : 1.0,
        };

        const finalRoute = getRouteName(finalRoutingResult);
        console.log(`[Observability] Smart Router - Original Confidence: ${originalConfidence.toFixed(2)} | Final Route: ${finalRoute} (via Clarification Agent)`);
        return finalRoutingResult;
      } else {
        const finalRoute = getRouteName(routingResult);
        console.log(`[Observability] Smart Router - Original Confidence: ${originalConfidence.toFixed(2)} | Final Route: ${finalRoute} (Fallback due to empty reply)`);
        return routingResult;
      }
    } else {
      const finalRoute = getRouteName(routingResult);
      console.log(`[Observability] Smart Router - Original Confidence: ${originalConfidence.toFixed(2)} | Final Route: ${finalRoute}`);
      return routingResult;
    }
  } catch (error: any) {
    // Fallback if classification fails
    const fallbackResult = { needsSearch: false, needsLargeContext: false, isStandardTask: false, isInformational: false, isBusinessGoal: false, confidence: 0.0 };
    const finalRoute = getRouteName(fallbackResult);
    console.log(`[Observability] Smart Router - Original Confidence: 0.00 | Final Route: ${finalRoute} (Fallback due to error: ${error.message})`);
    return fallbackResult;
  }
}

/**
 * Dynamically updates agent models and enables OpenRouter plugins based on classification.
 */
export function applyModelRouting(
  routing: RoutingResult,
  architect: AgentConfig,
  developer: AgentConfig,
  reviewer: AgentConfig,
): void {
  // Clear any previous search plugin configuration
  if (architect.extraBody) delete (architect.extraBody as any)["openrouter:plugins"];
  if (developer.extraBody) delete (developer.extraBody as any)["openrouter:plugins"];
  if (reviewer.extraBody) delete (reviewer.extraBody as any)["openrouter:plugins"];

  if (routing.needsSearch) {
    console.log("⚡ Smart Routing: Targetting Google Gemini 2.5 Flash with Live Search Grounding...");
    
    // Modify models to use Gemini 2.5 Flash with online search grounding
    (architect as any).model = 'google/gemini-2.5-flash:online';
    (developer as any).model = 'google/gemini-2.5-flash:online';
    (reviewer as any).model = 'google/gemini-2.5-flash:online';
  } else if (routing.isStandardTask && !routing.needsLargeContext) {
    console.log("⚡ Smart Routing: Targetting DeepSeek-Chat (Blazing fast & cost-efficient)...");
    
    (architect as any).model = 'deepseek/deepseek-chat';
    (developer as any).model = 'deepseek/deepseek-chat';
    (reviewer as any).model = 'deepseek/deepseek-chat';
  } else {
    console.log("⚡ Smart Routing: Targetting Balanced Team (Gemini 2.5 Pro Architect + DeepSeek Coder/Reviewer)...");
    
    (architect as any).model = 'google/gemini-2.5-pro';
    (developer as any).model = 'deepseek/deepseek-chat';
    (reviewer as any).model = 'deepseek/deepseek-chat';
  }
}
