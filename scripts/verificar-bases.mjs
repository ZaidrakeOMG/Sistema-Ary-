import {inspectAll} from './check-databases.mjs';
const results=await inspectAll();console.table(results);if(results.some(r=>r.estado==='ERROR'))process.exitCode=1;
