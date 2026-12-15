import {launch} from '../series/backrooms/server.js';
const app=await launch(Number(process.env.BACKROOMS_PORT??4321),{backend:'rust'});
console.log('OASIS Unified 2.0   '+app.url+'   '+app.backend);
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,app.close);
