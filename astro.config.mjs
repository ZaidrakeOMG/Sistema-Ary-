import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import react from '@astrojs/react';
export default defineConfig({output:'server',adapter:node({mode:'standalone'}),integrations:[react()],server:{host:'127.0.0.1',port:8788},security:{checkOrigin:true}});
