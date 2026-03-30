#!/usr/bin/env node

import { run } from './index.js';

// Run the analysis
run().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
