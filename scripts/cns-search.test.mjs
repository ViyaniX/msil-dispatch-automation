import test from 'node:test';
import assert from 'node:assert/strict';
import {searchTextIndex,searchTermsFor,matchesSearch,suggestionsFor} from '../lib/cns-search.ts';
const rows=new Map(Array.from({length:9100},(_,i)=>[i,['TRIP'+String(i).padStart(5,'0'),i%2?'TVPB':'BID','CNS'+i,i%3?'Sample Dealer':'Example Dealer',i%4?null:undefined]]));
const index=searchTextIndex(rows);
test('search results are identical to the previous filter for single, empty and multi-term search',()=>{
 for(const [q,selected] of [['',[]],['trip00001',[]],['TVPB',[]],['EXAMPLE DEALER',[]],['  trip',[]],['ignored',['CNS19','Sample Dealer']],['',['nonexistent','BID']],['',['']]]){
  const terms=searchTermsFor(q,selected);
  const before=[...rows].filter(([,row])=>selected.length?selected.some(term=>row.join(' ').toLowerCase().includes(term.toLowerCase())):!q||row.join(' ').toLowerCase().includes(q.toLowerCase())).map(([id])=>id);
  const after=[...rows.keys()].filter(id=>matchesSearch(index.get(id),terms));
  assert.deepEqual(after,before);
 }
});
test('suggestions keep ordering, exclude selected values, cap at 30 and skip closed search',()=>{
 const options=[...rows.values()].map(r=>r[0]).sort();
 for(const [query,selected,open] of [['trip',[],true],['  TRIP000 ',['TRIP00000'],true],['other',[],true],['',[],false]]){
  const before=open?options.filter(v=>!selected.includes(v)&&v.toLowerCase().includes(query.trim().toLowerCase())).slice(0,30):[];
  assert.deepEqual(suggestionsFor(options,selected,query,open),before);
 }
});
