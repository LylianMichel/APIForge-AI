import fs from 'node:fs';import {PublicApi,Verification} from '../types/api';
export function getAllApis():PublicApi[]{return JSON.parse(fs.readFileSync('data/apis.json','utf8'));}
export function getVerifications():Verification[]{return fs.existsSync('data/verifications.json')?JSON.parse(fs.readFileSync('data/verifications.json','utf8')):[];}
export function search(q:string){return getAllApis().filter(a=>`${a.name} ${a.description} ${a.category}`.toLowerCase().includes(q.toLowerCase()));}
