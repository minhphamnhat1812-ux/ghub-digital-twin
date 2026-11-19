import { writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
const secrets={ADMIN_USER:'local-test',ADMIN_PASS:randomBytes(24).toString('base64url'),JWT_SECRET:randomBytes(40).toString('base64url'),BACKUP_KEY:randomBytes(32).toString('base64'),OPS_KEY:randomBytes(32).toString('base64url')};
await writeFile('.dev.vars',Object.entries(secrets).map(([key,value])=>key+'='+JSON.stringify(value)).join('\n'));
