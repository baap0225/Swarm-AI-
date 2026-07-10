import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { getLocalMemoryContext, addLocalMemory } from './memory';
import { determineModelRouting, applyModelRouting } from './router';
import { extractRubric, RubricMiddleware, DeepAgent, shouldIncludeDesigner, shouldIncludeTester } from './rubric';
import type { AgentConfig, OpenMultiAgent } from './multi-agent';
import { ceo, cfo, cmo, coo, productReviewer, coordinator, contentDesigner, contentWriter, financialAnalyst, opsPlanner } from './business_agents';
import { runParallelSwarm, buildVirtualCompanySwarm } from './swarm_orchestrator';
import { formatCacheStats, parseCacheStats } from './cache';
import { injectPonytailTasks } from './utils';


/**
 * Starts an interactive, stateful chat session with the swarm team.
 * Dynamically routes models on every turn based on query intent.
 */
export async function startInteractiveChat(
  orchestrator: OpenMultiAgent,
  agents: { architect: AgentConfig; developer: AgentConfig; reviewer: AgentConfig; designer: AgentConfig; tester: AgentConfig; ponytail: AgentConfig },
): Promise<void> {
  const rl = createInterface({ input, output });
  console.log("\n==========================================");
  console.log("💬 ENTERING INTERACTIVE SWARM CHAT MODE");
  console.log("Type your instructions for the agents below.");
  console.log("Type 'exit' or 'quit' to exit the session.");
  console.log("==========================================\n");

  while (true) {
    let goal = '';
    try {
      goal = await rl.question('👤 You > ');
    } catch (err: any) {
      console.error(`Interface read error: ${err.message}`);
      break;
    }

    const trimmed = goal.trim();
    if (!trimmed) continue;
    if (trimmed.toLowerCase() === 'exit' || trimmed.toLowerCase() === 'quit') {
      console.log('Goodbye!');
      break;
    }

    const { goalWithoutRubric, rubric } = extractRubric(trimmed);

    console.log(`\n🚀 Swarm is starting work on: "${goalWithoutRubric}"...\n`);

    try {
      // 1. Smart Model Routing
      const routing = await determineModelRouting(orchestrator, goalWithoutRubric, async (q) => {
        return await rl.question(`\n❓ ${q}\n👤 You > `);
      });

      const memoryContext = await getLocalMemoryContext(goalWithoutRubric);
      if (memoryContext) {
        console.log(`💡 Loaded memory context:\n${memoryContext}\n`);
      }
      const finalGoal = memoryContext ? `${memoryContext}\n\nGoal: ${goalWithoutRubric}` : goalWithoutRubric;

      if (routing.isBusinessGoal) {
        console.log("⚡ Smart Routing: Detected business strategy/launch query. Spawning C-Suite Executive Swarm...");
        const nodes = buildVirtualCompanySwarm(goalWithoutRubric, {
          ceo, cfo, cmo, coo, productReviewer, coordinator,
          contentDesigner, contentWriter, financialAnalyst, opsPlanner
        });
        
        const supervisorMap = {
          ceo, cfo, cmo, coo
        };

        const result = await runParallelSwarm(orchestrator, nodes, supervisorMap);
        console.log(formatCacheStats(parseCacheStats(result.totalTokenUsage)));
        if (result.success) {
          await addLocalMemory(`User successfully completed C-Suite Swarm launch plan for goal: "${goalWithoutRubric}".`);
        }
        continue;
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
          console.log("⚡ Smart Routing: Detected informational query requiring live search. Running Google Gemini 2.5 Flash Online...");
        } else if (routing.needsLargeContext) {
          selectedModel = 'google/gemini-2.5-pro';
          console.log("⚡ Smart Routing: Detected informational query requiring large context. Running Google Gemini 2.5 Pro...");
        } else {
          console.log("⚡ Smart Routing: Detected standard informational query. Running DeepSeek-Chat (blazing fast fallback)...");
        }

        const result = await orchestrator.runAgent(
          {
            name: 'assistant',
            model: selectedModel,
            provider: 'openai',
            baseURL: 'https://openrouter.ai/api/v1',
            apiKey: process.env.OPENROUTER_API_KEY!,
            systemPrompt,
            tools: ['glob', 'grep', 'file_read'],
          },
          finalGoal
        );
        console.log("\n==========================================");
        console.log(`✅ EXECUTION STATUS: ${result.success ? 'SUCCESS' : 'FAILED'}`);
        console.log(`🪙 TOKENS CONSUMED: ${result.tokenUsage.input_tokens} In / ${result.tokenUsage.output_tokens} Out`);
        console.log("==========================================\n");
        console.log('\n[assistant output]\n' + result.output);

        if (result.success) {
          await addLocalMemory(`User successfully resolved: "${goalWithoutRubric}".`);
        }
        continue;
      }

      if (rubric) {
        console.log("⚡ Smart Routing: Detected rubric. Running self-correcting DeepAgent loop...");
        const rubricMiddleware = new RubricMiddleware({
          model: 'deepseek/deepseek-chat',
          tools: ['file_read', 'glob', 'bash'],
          maxIterations: 5,
        });

        const deepDevAgent = new DeepAgent(orchestrator, agents.developer, [rubricMiddleware]);
        const finalGoal = memoryContext ? `${memoryContext}\n\nGoal: ${goalWithoutRubric}` : goalWithoutRubric;

        const result = await deepDevAgent.invoke({
          goal: finalGoal,
          rubric,
        });

        console.log("\n==========================================");
        console.log(`✅ EXECUTION STATUS: ${result.success ? 'SUCCESS' : 'FAILED'}`);
        console.log(`🔄 ITERATIONS COMPLETED: ${result.iterations}`);
        console.log("==========================================\n");
        console.log('\n[DeepAgent output]\n' + result.output);

        if (result.success) {
          await addLocalMemory(`User successfully resolved rubric-based task: "${goalWithoutRubric}".`);
        }
        continue;
      }

      applyModelRouting(routing, agents.architect, agents.developer, agents.reviewer);

      const ponytailEnabled = process.env.PONYTAIL_ENABLED === 'true' || process.env.ponytail_enabled === 'true';

      // 2. Dynamic Team Creation with Routed Configs
      const teamName = `vibe-squad-${Math.random().toString(36).substring(2, 9)}`;
      const team = orchestrator.createTeam(teamName, {
        name: teamName,
        agents: ponytailEnabled
          ? [agents.architect, agents.developer, agents.reviewer, agents.designer, agents.tester, agents.ponytail]
          : [agents.architect, agents.developer, agents.reviewer, agents.designer, agents.tester],
        sharedMemory: true,
      });

      // 3. Execution
      const includeDesigner = shouldIncludeDesigner(finalGoal);
      const includeTester = shouldIncludeTester(finalGoal);

      console.log(`Pipeline routing: includeDesigner=${includeDesigner}, includeTester=${includeTester}`);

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
        console.log(`- ${task.title} [${task.id}] → ${task.assignee}`);
      }
      const result = await orchestrator.runTasks(team, finalTasks);
      console.log(formatCacheStats(parseCacheStats(result.totalTokenUsage)));

      const coordinatorOutput = result.agentResults.get('coordinator')?.output;
      const architectOutput = result.agentResults.get('architect')?.output;
      const developerOutput = result.agentResults.get('developer')?.output;
      const reviewerOutput = result.agentResults.get('reviewer')?.output;
      const ponytailOutput = result.agentResults.get('ponytail')?.output;

      if (coordinatorOutput) {
        console.log('\n[coordinator output]\n' + coordinatorOutput);
      }
      if (architectOutput) {
        console.log('\n[architect output]\n' + architectOutput);
      }
      if (developerOutput) {
        console.log('\n[developer output]\n' + developerOutput);
      }
      if (reviewerOutput) {
        console.log('\n[reviewer output]\n' + reviewerOutput);
      }
      if (ponytailOutput) {
        console.log('\n[ponytail output]\n' + ponytailOutput);
      }

      if (result.success) {
        await addLocalMemory(`User successfully built/modified: "${trimmed}".`);
      }
    } catch (err: any) {
      console.error(`\n❌ Error during swarm execution: ${err.message}`);
    }
  }
  rl.close();
}
