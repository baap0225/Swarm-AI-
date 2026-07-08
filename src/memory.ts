import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { getCurrentDirname } from './utils';

const execFilePromise = promisify(execFile);
const currentDir = typeof __dirname !== 'undefined'
  ? __dirname
  : getCurrentDirname(new Function('return import.meta.url')());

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
export async function getLocalMemoryContext(query: string, userId: string = 'default_user'): Promise<string> {
  if (process.env.ENABLE_LOCAL_MEMORY !== 'true') {
    return '';
  }
  try {
    const scriptPath = join(currentDir, '../local_memory.py');
    const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
    const sanitized = sanitizeInput(query);
    const sanitizedUserId = sanitizeInput(userId);
    
    const { stdout } = await execFilePromise(pythonCmd, [scriptPath, 'get', sanitized, '--user_id', sanitizedUserId], {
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
export async function addLocalMemory(text: string, userId: string = 'default_user'): Promise<void> {
  if (process.env.ENABLE_LOCAL_MEMORY !== 'true') {
    return;
  }
  try {
    const scriptPath = join(currentDir, '../local_memory.py');
    const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
    const sanitized = sanitizeInput(text);
    const sanitizedUserId = sanitizeInput(userId);
    
    await execFilePromise(pythonCmd, [scriptPath, 'add', sanitized, '--user_id', sanitizedUserId], {
      timeout: 10000, // 10-second timeout safety boundary
      maxBuffer: 1024 * 1024,
    });
  } catch (error: any) {
    console.error(`Local memory record error: ${error.stderr || error.message}`);
  }
}

