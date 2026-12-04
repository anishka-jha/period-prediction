import {cp,copyFile,mkdir} from 'node:fs/promises';
await mkdir(new URL('../public/',import.meta.url),{recursive:true});
await cp(new URL('../web/',import.meta.url),new URL('../public/',import.meta.url),{recursive:true});
await copyFile(new URL('../cycle.mjs',import.meta.url),new URL('../public/cycle.mjs',import.meta.url));
