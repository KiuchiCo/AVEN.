#!/usr/bin/env node
// npm run check:env -- /path/to/.env.production   (prints names and advice, never values)
import { main } from './check-env-lib.mjs';
process.exitCode = await main();
