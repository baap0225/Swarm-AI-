# Agentic Swarm Workspace & Node.js Utility

> [!NOTE]
> **Obsidian Users**: Open the [[SWARM_MAP.md|SWARM_MAP]] dashboard note to view the visual model of the Multi-Agent Swarms and navigate the codebase using the interactive Graph View.

This workspace contains a local **Multi-Agent Swarm Orchestrator** powered by the Open Multi-Agent framework, running on the Gemini API (via OpenAI-compatible routing). 

Additionally, it includes a simple browser-based **n8n Workflow Script Builder** utility.

---

## 🚀 Quick Start

### 1. Configure the Gemini API Key
Every agent in the swarm utilizes your Gemini API Key. Ensure it is set in your environment:
```powershell
# Windows PowerShell
$env:GEMINI_API_KEY="your_gemini_api_key"

# Linux/macOS Bash
export GEMINI_API_KEY="your_gemini_api_key"
```

### 2. Launch the Agent Chat UI
To deploy and interact with the agents via a web browser interface:
```bash
# Starts the local dashboard at http://localhost:3000
node server.js
```
Open `http://localhost:3000` in your web browser, type your goal (e.g. *"Build a React Pomodoro Timer app"*), and click **Deploy Agents** to trigger the swarm.

### 3. Run the CLI Orchestrator Directly
To execute tasks using the workspace configuration directly in the terminal:
```bash
# Executes the orchestrator
npx tsx vibe.ts
```

---

## 🌍 Running the Swarm in Any Project Directory (Global CLI)

You can link this project globally so that you can run the agent swarm directly from **any project folder** on your machine.

### 1. Link the Commands Globally
Open a terminal in this workspace folder (`c:/Users/shiva/OneDrive/Documents/vibe-workspace`) and run:
```bash
npm link
```
This registers two global terminal commands:
*   `smag`: Executes the agent CLI in your current folder.
*   `vibe-ui`: Launches the web dashboard interface for your current folder.

### 2. Work inside any other project
Now, open your terminal in **any project folder** (e.g. `C:\Users\shiva\Desktop\my-react-app`) and run:

*   **CLI Mode**:
    ```bash
    # 1. Start the interactive chat terminal (keeps loop open):
    smag chat
    # (or run 'smag' in any folder without tasks.json)

    # 2. Run the default tasks.json pipeline (batch mode):
    smag

    # 3. Or run a single custom goal directly (batch mode):
    smag "Analyze this directory and outline its structure"
    ```
    *(If you run interactive mode, you will enter a continuous chat prompt where you can input goals one after another without the program closing).*

*   **Web Dashboard Mode**:
    ```bash
    vibe-ui
    ```
    *(Launches the Web UI on port 3000. When you deploy agents, they will build files inside your active directory, not the orchestrator folder).*

---

## 🤖 The Swarm Architecture

The orchestrator spawns a collaborative team of five agents that execute a dynamically-routed 7-phase pipeline:

```mermaid
graph TD
    User([User Goal]) --> |1. Plan| Arc[Architect Agent]
    Arc --> |Creates architecture.md| Des[Designer Agent]
    Arc --> |No UI needed| Dev[Developer Agent]
    Des --> |2. Design CSS & Tokens| Dev
    Dev --> |3. Implement Code| Test[Tester Agent]
    Dev --> |No tests needed| Rev[Reviewer Agent]
    Test --> |4. Run Auto Tests| Rev
    Rev --> |5. QA Audit & review.md| Dev2[Developer Agent]
    Dev2 --> |6. Bug Fixes & Refinement| Test2[Tester Agent]
    Dev2 --> |No tests needed| Output([Working Codebase])
    Test2 --> |7. Final Test Run| Output
```

1.  **Senior Systems Architect** (`gemini-2.5-pro`): Analyzes requirements and outputs a detailed `architecture.md` specification without writing code.
2.  **Senior UI/UX Designer** (`deepseek-chat`): Dynamically invoked if UI/UX needs exist. Creates HSL design systems, variables, and writes CSS rules to `index.css`/`app.css` and notes to `DESIGN_NOTES.md`.
3.  **Expert Full-Stack Developer** (`deepseek-chat`): Reads the specs and design rules, then implements all markup, logic, and code.
4.  **Expert QA & Test Engineer** (`deepseek-chat`): Dynamically invoked if tests are requested. Writes Jest/automated test suites and runs them locally in the shell.
5.  **Senior Reviewer** (`deepseek-chat`): Inspects all generated code, styling, and test coverage to output a quality audit (`review.md`).
6.  **Developer Iteration**: Addresses all issues from `review.md` and runs final bug fixes.
7.  **Final QA Verification**: Re-runs all test suites to confirm green status.

---

## 🧠 Local Memory Integration (mem0)

The workspace has optional support for a local preference database powered by `mem0` and `qdrant`. When enabled, it acts as a "Ghost Plugin" that loads your personal development guidelines or preferences and injects them as context for the agent swarm automatically.

### 1. Enable Local Memory
Install the `mem0ai` library:
```bash
pip install mem0ai
```
Then, you can enable local memory either by setting an environment variable:
```powershell
# Windows PowerShell
$env:ENABLE_LOCAL_MEMORY="true"

# Linux/macOS Bash
export ENABLE_LOCAL_MEMORY="true"
```
Or simply by passing the `-m` or `--memory` flag directly to the CLI command:
```bash
# Start interactive chat with memory enabled:
smag chat -m

# Run a single task with memory enabled:
smag "Build a user login API" --memory
```

### 2. Store Your Preferences
Use the [local_memory.py](./local_memory.py) CLI helper to add guidelines:
```bash
# Add coding preference
python local_memory.py add "Always write TypeScript instead of JavaScript"

# Add package preference
python local_memory.py add "Always use CSS modules instead of Tailwind CSS for styling"
```

### 3. How the Swarm Uses Memory
Whenever you launch `smag` or `vibe-ui` with a goal or task list, the orchestrator:
1. Queries `local_memory.py` using your goal text.
2. Extracts related guidelines and highlights them as `[Local Memory Context]`.
3. Prepends this context to the Architect's planning task, ensuring the agents respect your preferred style throughout development.

---

## 🪙 Token Optimization Guide for Gemini API

To get the best possible agent output while minimizing Gemini API cost and token usage:

### 1. Use the Task dependency graph (`tasks.json`)
Running agents with a generic open-ended goal requires the coordinator to plan dynamically, leading to more LLM thinking steps and token consumption. By declaring exact tasks in [tasks.json](./tasks.json), you skip the planning step entirely, saving input tokens.

### 2. Optimize Agent Model Selection
*   **Pro Model for Planning**: Use `gemini-2.5-pro` only for the **Architect** role. Planning requires high intelligence and logic, where a smarter model prevents downstream code-generation mistakes.
*   **Flash Model for Execution**: Use `gemini-2.5-flash` for the **Developer** and **Reviewer** roles. Writing and reviewing code is fast and extremely cost-effective on Flash, resulting in 10x cheaper token costs.

### 3. Control Retries and Loop Counts
In `vibe.ts`, limit the `maxTurns` property for each agent:
*   Architect: Max 5 turns.
*   Developer: Max 10 turns.
*   Reviewer: Max 5 turns.

This prevents agents from entering infinite debugging loops, saving you from runaway token consumption.

### 4. Provide Specific Expected Outputs
By filling out the `expected_output` fields in your [tasks.json](./tasks.json), you guide the model to output exactly what is needed (e.g., *"A markdown table summarizing test coverage"*), reducing verbose chit-chat.

---

## 🛠️ n8n Utility (Secondary Feature)
If you want to run the browser-based utility that generates n8n Webhook JSON:
```bash
# Runs the n8n JSON generator at http://localhost:3000
# Make sure server.js is stopped first to avoid port conflicts!
node index.js
```