import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { sessionTraces } from './src/observability';

// 1. Force vibe.ts not to execute immediately when imported
process.env.VIBE_IN_PROCESS = 'true';

// 2. Import the in-process swarm session trigger
import { runVibeSession } from './vibe';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());

// Serve static assets from public folder
app.use(express.static(path.join(__dirname, 'public')));

interface ChatMessage {
  id: string;
  role: string;
  content: string;
  timestamp: number;
}

interface ChatSession {
  id: string;
  messages: ChatMessage[];
  createdAt: number;
  activeAgent?: string;
}

const chatSessions: Record<string, ChatSession> = {};

// Maintain active Server-Sent Events (SSE) connections for logs/chat streaming
interface SSEClient {
  res: express.Response;
}
let sseClients: Record<string, SSEClient[]> = {};

function broadcastToSession(sessionId: string, data: any) {
  const packet = `data: ${JSON.stringify(data)}\n\n`;
  if (sseClients[sessionId]) {
    sseClients[sessionId].forEach(client => {
      try {
        client.res.write(packet);
      } catch (err) {
        // client connection closed
      }
    });
  }
}

// Helper function to get role-specific response
const getAgentResponse = (role: string, userMessage: string): string => {
  const responses: Record<string, string> = {
    developer: `As a developer, I'd implement this feature using clean code practices. For "${userMessage}", we should consider error handling and edge cases.`,
    architect: `From an architecture perspective, "${userMessage}" suggests we need to evaluate scalability and system boundaries.`,
    designer: `Design-wise, "${userMessage}" implies we should focus on user experience and visual consistency.`,
    tester: `For testing "${userMessage}", we'll need comprehensive unit tests and integration tests.`
  };
  return responses[role] || `Received your message about "${userMessage}"`;
};

// SSE endpoint for real-time updates
app.get('/api/chat/stream/:sessionId', (req, res) => {
  const { sessionId } = req.params;
  
  if (!chatSessions[sessionId]) {
    chatSessions[sessionId] = {
      id: sessionId,
      messages: [],
      createdAt: Date.now(),
      activeAgent: 'developer'
    };
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
  });

  const client: SSEClient = { res };
  if (!sseClients[sessionId]) {
    sseClients[sessionId] = [];
  }
  sseClients[sessionId].push(client);

  // Send initial state
  res.write(`data: ${JSON.stringify({ type: 'init', session: chatSessions[sessionId] })}\n\n`);

  // Cleanup on close
  req.on('close', () => {
    if (sseClients[sessionId]) {
      sseClients[sessionId] = sseClients[sessionId].filter(c => c !== client);
    }
  });
});

// Chat endpoint
app.post('/api/chat', (req, res) => {
  const { sessionId, message, agentType } = req.body;
  
  if (!message || typeof message !== 'string') {
    return res.status(400).json({ error: "Invalid message" });
  }

  const activeSessionId = sessionId || randomUUID();

  // Validate or create session
  let session: ChatSession;
  if (chatSessions[activeSessionId]) {
    session = chatSessions[activeSessionId];
  } else {
    session = {
      id: activeSessionId,
      messages: [],
      createdAt: Date.now(),
      activeAgent: agentType || 'developer'
    };
    chatSessions[activeSessionId] = session;
  }

  if (agentType) {
    session.activeAgent = agentType;
  }

  // Add user message
  const userMessage: ChatMessage = {
    id: randomUUID(),
    role: 'user',
    content: message,
    timestamp: Date.now()
  };
  session.messages.push(userMessage);

  // Broadcast user message
  broadcastToSession(activeSessionId, {
    type: 'chat',
    message: userMessage
  });

  // Run the swarm in-process in the background
  (async () => {
    try {
      broadcastToSession(activeSessionId, { type: 'log', message: `>>> Deploying agent swarm for goal: "${message}"` });
      
      const swarmResult = await runVibeSession({
        goal: message,
        isInteractive: false,
        onLog: (msg) => {
          broadcastToSession(activeSessionId, { type: 'log', message: msg });
        },
        sessionId: activeSessionId,
        onTrace: (trace) => {
          broadcastToSession(activeSessionId, { type: 'trace', trace });
        }
      });

      const agentRole = session.activeAgent || 'developer';
      
      let responseContent = '';
      if (swarmResult) {
        if (swarmResult.agentOutputs && swarmResult.agentOutputs[agentRole]) {
          responseContent = swarmResult.agentOutputs[agentRole];
        } else if (swarmResult.output) {
          responseContent = swarmResult.output;
        } else {
          responseContent = `Swarm run completed successfully, but generated no specific output for ${agentRole}.`;
        }
      } else {
        responseContent = `Swarm execution completed, but returned no result.`;
      }

      const agentMessage: ChatMessage = {
        id: randomUUID(),
        role: agentRole as any,
        content: responseContent,
        timestamp: Date.now()
      };
      
      session.messages.push(agentMessage);
      broadcastToSession(activeSessionId, {
        type: 'chat',
        message: agentMessage
      });
    } catch (err: any) {
      broadcastToSession(activeSessionId, { type: 'log', message: `🚨 Swarm execution failed: ${err.message}` });
    }
  })().catch(console.error);

  return res.json({ 
    sessionId: activeSessionId,
    messages: session.messages 
  });
});

// Traces retrieval endpoint
app.get('/api/traces/:sessionId', async (req, res) => {
  const { sessionId } = req.params;
  
  if (sessionTraces[sessionId]) {
    return res.json({ sessionId, traces: sessionTraces[sessionId] });
  }

  try {
    const traceFilePath = path.join(__dirname, '.traces', `${sessionId}.json`);
    const data = await fs.readFile(traceFilePath, 'utf8');
    const parsed = JSON.parse(data);
    return res.json({ sessionId, traces: parsed });
  } catch (err) {
    // Ignore error and fall back
  }

  return res.json({ sessionId, traces: [] });
});

// Agent selection endpoint
app.post('/api/chat/:sessionId/agent', (req, res) => {
  const { sessionId } = req.params;
  const { agentType } = req.body;
  
  if (!chatSessions[sessionId]) {
    return res.status(404).json({ error: "Session not found" });
  }

  const validAgents = [
    'developer', 'architect', 'designer', 'tester', 'ponytail',
    'ceo', 'cfo', 'cmo', 'coo', 'board_advisor', 'coordinator',
    'content_designer', 'content_writer', 'financial_analyst', 'ops_planner'
  ];
  if (!validAgents.includes(agentType)) {
    return res.status(400).json({ error: "Invalid agent type" });
  }

  chatSessions[sessionId].activeAgent = agentType;
  return res.json({ success: true });
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`\n=========================================`);
  console.log(`🤖 Swarm UI Server is running!`);
  console.log(`👉 Open http://localhost:${PORT} in your browser`);
  console.log(`=========================================\n`);
});
