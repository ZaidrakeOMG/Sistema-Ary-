import {ensureChatSchema} from '../src/lib/chat-storage.mjs';import {db} from '../src/lib/auth.mjs';
let pool;try{pool=await db();await ensureChatSchema();console.log('OK: mensajería actualizada. Se conservaron los usuarios y mensajes.');}catch(e){console.error('ERROR: '+e.message);process.exitCode=1;}finally{if(pool)await pool.close();}
