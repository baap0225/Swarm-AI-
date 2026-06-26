import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { getCurrentDirname } from './utils';

const currentDir = getCurrentDirname(import.meta.url);
const envPath = join(currentDir, '../.env');

if (existsSync(envPath)) {
  try {
    const envContent = readFileSync(envPath, 'utf8');
    for (const line of envContent.split('\n')) {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith('#')) {
        const [key, ...valueParts] = trimmed.split('=');
        const value = valueParts.join('=').trim().replace(/^["']|["']$/g, '');
        if (key) {
          process.env[key.trim()] = value;
        }
      }
    }
  } catch (error: any) {
    console.error(`Error loading .env file: ${error.message}`);
  }
}

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;

if (!OPENROUTER_API_KEY || OPENROUTER_API_KEY.trim() === '') {
  console.error("FATAL: OPENROUTER_API_KEY environment variable is missing.");
  process.exit(1);
}

if (!/^[a-zA-Z0-9-_]+$/.test(OPENROUTER_API_KEY) || OPENROUTER_API_KEY.length < 20) {
  console.error("FATAL: OPENROUTER_API_KEY format is invalid or insecure.");
  process.exit(1);
}
