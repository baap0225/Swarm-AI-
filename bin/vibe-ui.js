#!/usr/bin/env node

const { spawn } = require('child_process');
const path = require('path');

const serverPath = path.join(__dirname, '../server.ts');
const cmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const args = ['tsx', serverPath, ...process.argv.slice(2)];

const child = spawn(cmd, args, {
  stdio: 'inherit',
  cwd: process.cwd(),
  env: {
    ...process.env,
    NODE_OPTIONS: '--no-deprecation'
  },
  shell: true
});

child.on('close', (code) => {
  process.exit(code);
});
