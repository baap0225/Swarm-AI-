import './src/load-env';
import { join } from 'node:path';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { startLangsmithSessionRun, endLangsmithSessionRun, logTrace } from './src/observability';
import type { OrchestratorEvent } from './src/multi-agent';
import { architect, developer, reviewer, designer, tester, ponytail } from './src/agents';
import { getLocalMemoryContext, addLocalMemory } from './src/memory';
import { listWorkspaceFiles, ensureDemoArtifacts, loadTasksFromFile, normalizeTasks, injectPonytailTasks } from './src/utils';
import { startInteractiveChat } from './src/chat';
import { determineModelRouting, applyModelRouting } from './src/router';
import { RubricMiddleware, DeepAgent, runAgentWithRubric, extractRubric, shouldIncludeDesigner, shouldIncludeTester } from './src/rubric';
export { RubricMiddleware, DeepAgent, runAgentWithRubric, extractRubric, shouldIncludeDesigner, shouldIncludeTester };
import { ceo, cfo, cmo, coo, productReviewer, coordinator, contentDesigner, contentWriter, financialAnalyst, opsPlanner } from './src/business_agents';
import { runParallelSwarm, buildVirtualCompanySwarm } from './src/swarm_orchestrator';
import { formatCacheStats, parseCacheStats } from './src/cache';


// ============================================================================
// LOG REDIRECTION HELPERS FOR IN-PROCESS EXECUTION
// ============================================================================
export interface VibeSessionOptions {
  goal?: string;
  isInteractive?: boolean;
  onLog?: (message: string) => void;
  sessionId?: string;
  onTrace?: (trace: any) => void;
  ponytail_enabled?: boolean;
}

export interface VibeSessionResult {
  success: boolean;
  output: string;
  agentOutputs?: Record<string, string>;
}

let activeLogCallback: ((message: string) => void) | undefined;

export function log(message: string) {
  console.log(message);
  if (activeLogCallback) {
    activeLogCallback(message);
  }
}

export function logError(message: string) {
  console.error(message);
  if (activeLogCallback) {
    activeLogCallback(message);
  }
}

// ============================================================================
// 0. THE HOIST-PROOF NETWORK INTERCEPTOR
// MUST RUN BEFORE ANY FRAMEWORK IMPORTS
// ============================================================================
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const response = await originalFetch(input, init);
  
  // If the API rejects it, FORCE the app to crash and dump the error
  if (!response.ok) {
    logError('\n🚨 [OPENROUTER API REJECTED THE REQUEST]');
    logError(`HTTP Status: ${response.status}`);
    logError(`Error Details: ${await response.clone().text()}\n`);
    process.exit(1); // Prevents the framework from swallowing the error
  }
  return response;
};

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY!;

// ============================================================================
// 1. ORCHESTRATOR PROGRESS TRACKER
// ============================================================================
function handleProgress(event: OrchestratorEvent): void {
  const agent = event.agent ?? 'n/a';
  const task = event.task ?? 'n/a';
  switch (event.type) {
    case 'agent_start':
      log(`[AGENT] start  agent=${agent}`);
      break;
    case 'agent_complete':
      log(`[AGENT] done   agent=${agent}`);
      break;
    case 'task_start':
      log(`[TASK]  start  task=${task} agent=${agent}`);
      break;
    case 'task_complete':
      log(`[TASK]  done   task=${task} agent=${agent}`);
      break;
    case 'task_retry':
      log(`[TASK]  retry  task=${task} agent=${agent}`);
      break;
    case 'message':
      log(`[MSG]          agent=${agent} data=${typeof event.data === 'string' ? event.data : JSON.stringify(event.data)}`);
      break;
    case 'error':
      log(`[ERROR]        agent=${agent} data=${typeof event.data === 'string' ? event.data : JSON.stringify(event.data)}`);
      break;
  }
}

// ============================================================================
// 2. MAIN SWARM INITIALIZER AND PROCESSOR
// ============================================================================
export async function runVibeSession(options?: VibeSessionOptions): Promise<VibeSessionResult> {
  const sessionId = options?.sessionId || randomUUID();
  const rawGoal = options?.goal?.trim() || '';
  
  await startLangsmithSessionRun(sessionId, rawGoal || 'Workspace Swarm Run');
  
  let finalResult: VibeSessionResult = { success: false, output: 'Execution failed.' };
  try {
    finalResult = await runVibeSessionInner({ ...options, sessionId }, sessionId);
    return finalResult;
  } finally {
    if (finalResult && finalResult.output) {
      await endLangsmithSessionRun(sessionId, finalResult.output);
    }
  }
}

async function runVibeSessionInner(options: VibeSessionOptions, sessionId: string): Promise<VibeSessionResult> {
  // Bind the logging callback if provided
  activeLogCallback = options?.onLog;

  log('Workspace files visible to this run:');
  const workspaceLines: string[] = [];
  await listWorkspaceFiles(process.cwd(), 3, 0, '', workspaceLines);
  log('');

  // Load the framework after the fetch patch so every request is intercepted.
  const { OpenMultiAgent } = await import('./src/multi-agent/dist/index.js');

  const orchestrator = new OpenMultiAgent({
    defaultModel: 'deepseek/deepseek-chat',
    defaultProvider: 'openai',
    defaultBaseURL: OPENROUTER_BASE_URL,
    defaultApiKey: OPENROUTER_API_KEY,
    maxConcurrency: 2,
    onProgress: handleProgress,
    onTrace: async (event) => {
      const logged = await logTrace(sessionId, event);
      if (logged && options?.onTrace) {
        options.onTrace(logged);
      }
    }
  });

  const taskList = await loadTasksFromFile();
  const args = process.argv.slice(2);

  // Check if user ran 'chat-m' and normalize to 'chat' with memory enabled
  const chatMIndex = args.findIndex(arg => arg.toLowerCase() === 'chat-m');
  if (chatMIndex !== -1) {
    process.env.ENABLE_LOCAL_MEMORY = 'true';
    args[chatMIndex] = 'chat';
  }

  // Parse standard memory flags (-m, --memory) or handle attached flags (e.g. -am, -m)
  const memoryIndex = args.findIndex(arg => arg === '--memory' || arg === '-m' || arg.match(/^-[a-zA-Z]*m[a-zA-Z]*$/));
  if (memoryIndex !== -1) {
    process.env.ENABLE_LOCAL_MEMORY = 'true';
    if (args[memoryIndex] === '-m' || args[memoryIndex] === '--memory') {
      args.splice(memoryIndex, 1);
    } else {
      args[memoryIndex] = args[memoryIndex].replace('m', '');
    }
  }

  // Use options.goal or process VIBE_GOAL env / args
  const cliGoal = args.join(' ').trim();
  const envGoal = process.env.VIBE_GOAL?.trim();
  const rawGoal = options?.goal?.trim() ?? (cliGoal || envGoal);

  const { goalWithoutRubric, rubric } = extractRubric(rawGoal ?? '');
  const customGoal = goalWithoutRubric;

  const isInteractive = 
    options?.isInteractive ?? (
      rawGoal === '-i' || 
      rawGoal === '--interactive' || 
      rawGoal === 'chat' || 
      (!rawGoal && (!taskList || taskList.length === 0))
    );

  if (isInteractive) {
    await startInteractiveChat(orchestrator, { architect, developer, reviewer, designer, tester, ponytail });
    return {
      success: true,
      output: 'Interactive session completed.',
      agentOutputs: {}
    };
  }

  log("==========================================");
  log("🚀 INITIATING MULTI-AGENT ORCHESTRATION");
  log("==========================================\n");

  let queryText = customGoal || '';
  if (!customGoal && taskList && taskList.length > 0) {
    queryText = taskList.map(t => `${t.title}: ${t.description}`).join(' | ');
  }

  // 1. Run Smart Model Routing
  const routing = await determineModelRouting(orchestrator, queryText, async (q) => {
    if (!process.stdin.isTTY) {
      return '';
    }
    try {
      const readline = await import('node:readline/promises');
      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
      });
      try {
        return await rl.question(`\n❓ ${q}\n👤 You > `);
      } finally {
        rl.close();
      }
    } catch {
      return '';
    }
  });

  if (routing.isBusinessGoal) {
    log("⚡ Smart Routing: Detected business strategy/launch query. Spawning C-Suite Executive Swarm...");
    const nodes = buildVirtualCompanySwarm(queryText, {
      ceo, cfo, cmo, coo, productReviewer, coordinator,
      contentDesigner, contentWriter, financialAnalyst, opsPlanner
    });
    
    const supervisorMap = {
      ceo, cfo, cmo, coo
    };

    const result = await runParallelSwarm(orchestrator, nodes, supervisorMap);
    const statsLog = formatCacheStats(parseCacheStats(result.totalTokenUsage));
    log(statsLog);
    
    let productReviewContent = 'C-Suite Swarm plan executed successfully.';
    if (existsSync('product_review.md')) {
      productReviewContent = readFileSync('product_review.md', 'utf8');
    }

    if (result.success) {
      await addLocalMemory(`User successfully completed C-Suite Swarm launch plan for goal: "${queryText}".`);
    }

    return {
      success: result.success,
      output: productReviewContent,
      agentOutputs: { product_reviewer: productReviewContent }
    };
  }

  if (routing.isInformational) {
    let selectedModel = 'deepseek/deepseek-chat';
    let systemPrompt = `You are a helpful codebase assistant. You have read-only access to the workspace.
    
COMPLETENESS & ANTI-LAZY RULES:
- You MUST NOT stop executing or return a conversational response promising future actions (e.g. "I will check that next" or "Let me know if I should read Y").
- You MUST immediately use your tools ('glob', 'grep', 'file_read') to inspect the directory structure and file contents to perform a complete, thorough, and comprehensive analysis of the codebase.
- Provide all findings and final explanations directly in your output.`;
    
    if (routing.needsSearch) {
      selectedModel = 'google/gemini-2.5-flash:online';
      systemPrompt = `You are a helpful assistant with access to real-time Google Search and read-only access to the workspace.
      
COMPLETENESS & ANTI-LAZY RULES:
- You MUST NOT output conversational promises of future work.
- Use Google Search to fetch dynamic facts, specs, or pricing. Use 'glob', 'grep', and 'file_read' to inspect workspace files if referenced.
- Provide a comprehensive, accurate, and fully completed final answer immediately.`;
      log("⚡ Smart Routing: Detected informational query requiring live search. Running Google Gemini 2.5 Flash Online...");
    } else if (routing.needsLargeContext) {
      selectedModel = 'google/gemini-2.5-pro';
      log("⚡ Smart Routing: Detected informational query requiring large context. Running Google Gemini 2.5 Pro...");
    } else {
      log("⚡ Smart Routing: Detected standard informational query. Running DeepSeek-Chat (blazing fast fallback)...");
    }

    const result = await orchestrator.runAgent(
      {
        name: 'assistant',
        model: selectedModel,
        provider: 'openai',
        baseURL: OPENROUTER_BASE_URL,
        apiKey: OPENROUTER_API_KEY!,
        systemPrompt,
        tools: ['glob', 'grep', 'file_read'],
      },
      queryText
    );
    log("\n==========================================");
    log(`✅ EXECUTION STATUS: ${result.success ? 'SUCCESS' : 'FAILED'}`);
    log(`🪙 TOKENS CONSUMED: ${result.tokenUsage.input_tokens} In / ${result.tokenUsage.output_tokens} Out`);
    log("==========================================\n");
    log('\n[assistant output]\n' + result.output);
    return {
      success: result.success,
      output: result.output,
      agentOutputs: { assistant: result.output }
    };
  }

  if (rubric) {
    log("⚡ Smart Routing: Detected rubric. Running self-correcting DeepAgent loop...");
    
    // Configure RubricMiddleware with standard verification tools
    const rubricMiddleware = new RubricMiddleware({
      model: 'deepseek/deepseek-chat',
      tools: ['file_read', 'glob', 'bash'],
      maxIterations: 5,
    });

    const deepDevAgent = new DeepAgent(orchestrator, developer, [rubricMiddleware]);

    const memoryContext = await getLocalMemoryContext(queryText);
    if (memoryContext) {
      log(`💡 Loaded local memory context:\n${memoryContext}\n`);
    }
    const finalGoal = memoryContext ? `${memoryContext}\n\nGoal: ${customGoal}` : customGoal;

    const result = await deepDevAgent.invoke({
      goal: finalGoal,
      rubric,
    });

    log("\n==========================================");
    log(`✅ EXECUTION STATUS: ${result.success ? 'SUCCESS' : 'FAILED'}`);
    log(`🔄 ITERATIONS COMPLETED: ${result.iterations}`);
    log("==========================================\n");
    log('\n[DeepAgent output]\n' + result.output);

    if (result.success) {
      await addLocalMemory(`User successfully resolved rubric-based task: "${customGoal}".`);
    }
    return {
      success: result.success,
      output: result.output,
      agentOutputs: { developer: result.output }
    };
  }

  applyModelRouting(routing, architect, developer, reviewer);

  const ponytailEnabled = options?.ponytail_enabled ?? (process.env.PONYTAIL_ENABLED === 'true' || process.env.ponytail_enabled === 'true');

  // 2. Dynamically Create Team based on Routing Configs
  const teamName = `vibe-squad-${Math.random().toString(36).substring(2, 9)}`;
  const team = orchestrator.createTeam(teamName, {
    name: teamName,
    agents: ponytailEnabled
      ? [architect, developer, reviewer, designer, tester, ponytail]
      : [architect, developer, reviewer, designer, tester],
    sharedMemory: true, 
  });

  const memoryContext = await getLocalMemoryContext(queryText);
  if (memoryContext) {
    log(`💡 Loaded local memory context:\n${memoryContext}\n`);
  }

  let result;
  if (customGoal || (!taskList || taskList.length === 0)) {
    const activeGoal = customGoal || 'Create a useful artifact in this workspace. Read the existing files, plan the work, implement it, and leave the result behind as files in the current directory.';
    const finalGoal = memoryContext ? `${memoryContext}\n\nGoal: ${activeGoal}` : activeGoal;
    
    log(`Goal: ${activeGoal}`);
    log('Running deterministic sequential swarm pipeline.');
    
    const includeDesigner = shouldIncludeDesigner(finalGoal);
    const includeTester = shouldIncludeTester(finalGoal);

    log(`Pipeline routing: includeDesigner=${includeDesigner}, includeTester=${includeTester}`);

    const tasks = [];

    // 1. Planning (Always)
    tasks.push({
      id: 'task_1',
      title: 'Architecture & Planning',
      description: `Analyze requirements and write detailed architectural specifications for: "${finalGoal}". Write your plan to architecture.md.`,
      assignee: 'architect',
    });

    let prevTaskId = 'task_1';

    // 2. UI/UX Design (Conditional)
    if (includeDesigner) {
      tasks.push({
        id: 'task_2',
        title: 'UI/UX Design & CSS System',
        description: `Read the architecture specifications in architecture.md and write the design system, variables, layouts, and styles into index.css for: "${finalGoal}". Log your styling decisions in DESIGN_NOTES.md.`,
        assignee: 'designer',
        dependsOn: [prevTaskId],
      });
      prevTaskId = 'task_2';
    }

    // 3. Implementation (Always)
    tasks.push({
      id: 'task_3',
      title: 'Implementation & Coding',
      description: `Read the architecture specs in architecture.md and the design system in index.css/DESIGN_NOTES.md (if it exists), then fully implement all functional logic, markup, and code files for: "${finalGoal}".`,
      assignee: 'developer',
      dependsOn: [prevTaskId],
    });
    prevTaskId = 'task_3';

    // 4. Test Suite Generation & Run (Conditional)
    if (includeTester) {
      tasks.push({
        id: 'task_4',
        title: 'Test Suite Generation & Run',
        description: `Write automated tests (e.g. Jest unit and integration tests) for: "${finalGoal}" and run them locally in the shell to verify correctness, logging the test results.`,
        assignee: 'tester',
        dependsOn: [prevTaskId],
      });
      prevTaskId = 'task_4';
    }

    // 5. Code Review (Always)
    tasks.push({
      id: 'task_5',
      title: 'Code Review & Audit',
      description: `Review the implemented code files, CSS styling, and test coverage for "${finalGoal}". Write findings and action items to review.md.`,
      assignee: 'reviewer',
      dependsOn: [prevTaskId],
    });
    prevTaskId = 'task_5';

    // 6. Bug Fixing (Always)
    tasks.push({
      id: 'task_6',
      title: 'Bug Fixing & Refinement',
      description: `Address all bugs and review actions in review.md and finalize all code and CSS files for: "${finalGoal}".`,
      assignee: 'developer',
      dependsOn: [prevTaskId],
    });
    prevTaskId = 'task_6';

    // 7. Final Test Verification (Conditional)
    if (includeTester) {
      tasks.push({
        id: 'task_7',
        title: 'Final Test Verification',
        description: `Re-run all automated tests for: "${finalGoal}" to confirm everything passes cleanly with green status.`,
        assignee: 'tester',
        dependsOn: [prevTaskId],
      });
    }

    const finalTasks = injectPonytailTasks(tasks, ponytailEnabled);
    for (const task of finalTasks) {
      log(`- ${task.title} [${task.id}] → ${task.assignee}`);
    }
    result = await orchestrator.runTasks(team, finalTasks);

    if (result.success && customGoal) {
      await addLocalMemory(`User successfully built/modified: "${customGoal}".`);
    }
  } else if (taskList && taskList.length > 0) {
    log('Using tasks.json interface.');
    const normalizedTasks = normalizeTasks(taskList);
    if (memoryContext && normalizedTasks.length > 0) {
      // Prepend memory context to the first task so the Architect starts with it.
      normalizedTasks[0].description = `${memoryContext}\n\n${normalizedTasks[0].description}`;
    }
    const finalTasks = injectPonytailTasks(normalizedTasks, ponytailEnabled);
    for (const task of finalTasks) {
      const idLabel = task.id ? ` [${task.id}]` : '';
      log(`- ${task.title}${idLabel} → ${task.assignee ?? 'unassigned'}`);
    }
    result = await orchestrator.runTasks(team, finalTasks);
  }

  if (!result) {
    return {
      success: false,
      output: 'No result generated.',
    };
  }

  log(formatCacheStats(parseCacheStats(result.totalTokenUsage)));
  
  const coordinatorOutput = result.agentResults.get('coordinator')?.output;
  const architectOutput = result.agentResults.get('architect')?.output;
  const developerOutput = result.agentResults.get('developer')?.output;
  const reviewerOutput = result.agentResults.get('reviewer')?.output;
  const ponytailOutput = result.agentResults.get('ponytail')?.output;

  if (coordinatorOutput) {
    log('\n[coordinator output]\n' + coordinatorOutput);
  }

  if (architectOutput) {
    log('\n[architect output]\n' + architectOutput);
  }

  if (developerOutput) {
    log('\n[developer output]\n' + developerOutput);
  }

  if (reviewerOutput) {
    log('\n[reviewer output]\n' + reviewerOutput);
  }

  if (ponytailOutput) {
    log('\n[ponytail output]\n' + ponytailOutput);
  }

  if (!customGoal) {
    await ensureDemoArtifacts(workspaceLines);
  }

  const agentOutputs: Record<string, string> = {};
  if (result && result.agentResults) {
    for (const [agentName, res] of result.agentResults.entries()) {
      agentOutputs[agentName] = res.output;
    }
  }

  let outputText = '';
  if (developerOutput) {
    outputText = developerOutput;
  } else if (coordinatorOutput) {
    outputText = coordinatorOutput;
  } else if (architectOutput) {
    outputText = architectOutput;
  } else if (result) {
    const entries = Array.from(result.agentResults?.entries() || []);
    if (entries.length > 0) {
      outputText = entries[entries.length - 1][1].output || '';
    } else {
      outputText = 'Tasks run completed.';
    }
  } else {
    outputText = 'No output generated.';
  }

  return {
    success: result ? result.success : false,
    output: outputText,
    agentOutputs
  };
}

// Only execute automatically if this file is the main entry point being executed directly
const isMain = () => {
  if (!process.argv[1]) return false;
  try {
    const mainPath = realpathSync(process.argv[1]);
    const thisPath = realpathSync(fileURLToPath(import.meta.url));
    return mainPath === thisPath;
  } catch {
    return false;
  }
};

if (isMain()) {
  runVibeSession().catch(console.error);
}