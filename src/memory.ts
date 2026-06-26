import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { getCurrentDirname } from './utils';

const execFilePromise = promisify(execFile);
const currentDir = getCurrentDirname(import.meta.url);

/**
 * Sanitizes input text to prevent process/argument manipulation.
 * Truncates inputs to 4000 characters, strips null bytes, and removes non-printable characters.
 */
function sanitizeInput(input: string): string {
  let sanitized = input.slice(0, 4000);
  sanitized = sanitized.replace(/\0/g, '');
  sanitized = sanitized.replace(/[^\x20-\x7E\r\n\t]/g, '');
  return sanitized.trim();
}

/**
 * Queries the Python-based mem0 memory vector store for contextual matches.
 * Uses non-blocking asynchronous process calls with a strict 10s execution timeout.
 */
export async function getLocalMemoryContext(query: string): Promise<string> {
  if (process.env.ENABLE_LOCAL_MEMORY !== 'true') {
    return '';
  }
  try {
    const scriptPath = join(currentDir, '../local_memory.py');
    const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
    const sanitized = sanitizeInput(query);
    
    const { stdout } = await execFilePromise(pythonCmd, [scriptPath, 'get', sanitized], {
      timeout: 10000, // 10-second timeout safety boundary
      encoding: 'utf8',
      maxBuffer: 1024 * 1024,
    });
    
    return stdout.trim();
  } catch (error: any) {
    console.error(`Local memory retrieval error: ${error.stderr || error.message}`);
    return '';
  }
}

/**
 * Records a successful execution summary into the local mem0 memory store.
 * Uses non-blocking asynchronous process calls with a strict 10s execution timeout.
 */
export async function addLocalMemory(text: string): Promise<void> {
  if (process.env.ENABLE_LOCAL_MEMORY !== 'true') {
    return;
  }
  try {
    const scriptPath = join(currentDir, '../local_memory.py');
    const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
    const sanitized = sanitizeInput(text);
    
    await execFilePromise(pythonCmd, [scriptPath, 'add', sanitized], {
      timeout: 10000, // 10-second timeout safety boundary
      maxBuffer: 1024 * 1024,
    });
  } catch (error: any) {
    console.error(`Local memory record error: ${error.stderr || error.message}`);
  }
}
