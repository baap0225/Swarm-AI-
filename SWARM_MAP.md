# 🧠 Agent Swarm Workspace Map

Welcome to the **Agent Swarm Workspace**! This workspace functions as a local multi-agent company orchestrator.

Use this map to understand how the agent swarms are designed, their relationships, and the documents they generate. In Obsidian's **Graph View**, this note acts as the central hub connecting the **Developer Swarm** and the **Business Swarm**.

---

## 🛠️ Developer Swarm (Coding & Technical Pipeline)

The Developer Swarm is triggered for technical and code-generation tasks. It runs a sequential and conditional pipeline to design, implement, test, and audit software components.

### 🔄 Developer Swarm Workflow
```mermaid
graph TD
    User([✉️ User Goal]) --> |Plan| Arc["[[prompts/architect|Architect Agent]]"]
    Arc --> |architecture.md| Des["[[prompts/designer|Designer Agent]]"]
    Arc --> |No UI needed| Dev["[[prompts/developer|Developer Agent]]"]
    Des --> |DESIGN_NOTES.md / index.css| Dev
    Dev --> |Source Code| Test["[[prompts/tester|Tester Agent]]"]
    Dev --> |No tests needed| Rev["[[prompts/reviewer|Reviewer Agent]]"]
    Test --> |Unit Tests| Rev
    Rev --> |review.md| Dev
    Dev --> |Optimized Code| Pony["[[prompts/ponytail|Ponytail Agent]]"]
    Pony --> Output([🏁 Working Codebase])
```

### 🤖 Developer Agents
*   **[[prompts/architect|Architect Agent]]**: Formulates the high-level specification and contract in [[architecture]].
*   **[[prompts/designer|Designer Agent]]**: Defines design tokens, HSL color palettes, and base CSS styling in [[DESIGN_NOTES]] and `index.css`.
*   **[[prompts/developer|Developer Agent]]**: Implements the code files based on the specification and design.
*   *   **[[prompts/tester|Tester Agent]]**: Generates automated test suites and runs them locally.
*   **[[prompts/reviewer|Reviewer Agent]]**: Performs code audit and records feedback and action items in [[review]].
*   **[[prompts/ponytail|Ponytail Agent]]**: Reviews developer changes to prune unnecessary or speculative code.

### 📄 Developer Artifacts
*   **[[architecture]]**: System design and file mappings.
*   **[[DESIGN_NOTES]]**: UX/UI color palettes, typography, and animation choices.
*   **[[review]]**: Quality assurance audits and bug fixing directives.

---

## 💼 Business Swarm (C-Suite Company Orchestrator)

The Business Swarm is triggered for strategic, business, and content planning goals. It simulates a virtual company hierarchy with parallel execution, conflict resolution, and quality checkpoints.

### 🔄 Business Swarm Workflow
```mermaid
graph TD
    Goal([✉️ User Goal]) --> CEO["[[prompts/ceo|CEO Agent]]"]
    CEO --> |strategy.md| CFO["[[prompts/cfo|CFO Agent]]"]
    CEO --> |strategy.md| CMO["[[prompts/cmo|CMO Agent]]"]
    CEO --> |strategy.md| COO["[[prompts/coo|COO Agent]]"]
    
    CFO --> |financials.md| Coord["[[prompts/coordinator|Coordinator Agent]]"]
    CMO --> |marketing.md| Coord
    COO --> |operations.md| Coord
    
    Coord --> |conflicts.md| CFO
    Coord --> |conflicts.md| CMO
    Coord --> |conflicts.md| COO
    
    CFO -.-> |Delegates| FA["[[prompts/financial_analyst|Financial Analyst]]"]
    CMO -.-> |Delegates| CD["[[prompts/content_designer|Content Designer]]"]
    CMO -.-> |Delegates| CW["[[prompts/content_writer|Content Writer]]"]
    COO -.-> |Delegates| OP["[[prompts/ops_planner|Operations Planner]]"]
    
    FA & CD & CW & OP --> PR["[[prompts/product_reviewer|Product Reviewer]]"]
    PR --> |product_review.md| Output([🏁 Approved Swarm Output])
```

### 🤖 Business Executives (Tier 1 & 2)
*   **[[prompts/ceo|CEO Agent]]**: Sets overall vision, 90-day bet, and success criteria in [[strategy]].
*   **[[prompts/cfo|CFO Agent]]**: Outlines financial projections, pricing tiers, and budgets in [[financials]].
*   **[[prompts/cmo|CMO Agent]]**: Formulates GTM, channel testing strategies, and marketing scope in [[marketing]].
*   **[[prompts/coo|COO Agent]]**: Establishes 30-60-90 day operations plan and tool stacks in [[operations]].
*   **[[prompts/coordinator|Coordinator Agent]]**: Analyzes executive drafts and highlights contradictions or budget mismatches in [[conflicts]].

### 🤖 Business Specialists (Tier 3 Workers)
*   **[[prompts/financial_analyst|Financial Analyst]]**: Builds detailed financial model and unit economics in [[financial_model]].
*   **[[prompts/content_designer|Content Designer]]**: Defines visual layout wireframes and brand palettes in [[content_design]].
*   **[[prompts/content_writer|Content Writer]]**: Generates outreach scripts, LinkedIn posts, and ad copy in [[content_copy]].
*   **[[prompts/ops_planner|Operations Planner]]**: Outlines day-by-day checklist for the first two weeks in `weekly_plan.md` (or [[weekly_plan]]).
*   **[[prompts/product_reviewer|Product Reviewer Agent]]**: Performs final pre-mortem review of all drafts and sub-agent outputs, outputting a critique in [[product_review]].

---

## 📎 Main Swarm Execution Entries
*   **[[README]]**: CLI and setup guidelines.
*   **[[vibe-workspace-map]]**: Current code layout map.
*   **[[plan]]**: Basic feature implementation roadmap.
