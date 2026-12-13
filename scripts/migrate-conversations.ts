import { readFile } from 'node:fs/promises';
import { pool } from '../lib/server/conversations/db';
async function main(){await pool().query(await readFile(new URL('../migrations/001_conversations.sql',import.meta.url),'utf8'));await pool().end();console.log('Conversation migrations applied');}void main();
