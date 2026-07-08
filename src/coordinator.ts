import { OpenMultiAgent } from './multi-agent';
import { coordinator } from './business_agents';
import { existsSync, readFileSync } from 'node:fs';

/**
 * Executes the Coordinator agent step.
 * Reads all executive drafts, analyzes them for contradictions, and outputs to conflicts.md.
 */
export async function runCoordinatorStep(orchestrator: OpenMultiAgent): Promise<string> {
  const strategy = existsSync('strategy.md') ? readFileSync('strategy.md', 'utf8') : 'No strategy.md found.';
  const financials = existsSync('financials.md') ? readFileSync('financials.md', 'utf8') : 'No financials.md found.';
  const marketing = existsSync('marketing.md') ? readFileSync('marketing.md', 'utf8') : 'No marketing.md found.';
  const operations = existsSync('operations.md') ? readFileSync('operations.md', 'utf8') : 'No operations.md found.';
  const hrPlan = existsSync('hr_plan.md') ? readFileSync('hr_plan.md', 'utf8') : 'No hr_plan.md found.';

  const prompt = `Perform cross-functional coordination. Analyze these drafts for contradictions, budget mismatches, timeline conflicts, resource overlaps, or missing handoffs:

=== strategy.md ===
${strategy}

=== financials.md ===
${financials}

=== marketing.md ===
${marketing}

=== operations.md ===
${operations}

=== hr_plan.md ===
${hrPlan}

Find every contradiction, gap, and integration failure. Ensure every department's output is consistent. Write the conflicts report directly to conflicts.md.`;

  const result = await orchestrator.runAgent(coordinator, prompt);
  return result.output;
}
