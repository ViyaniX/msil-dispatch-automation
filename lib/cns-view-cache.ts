import {cnsDateDefaults,primaryPodDates} from "./cns-engine";
import type {Job,State} from "./cns-model";
import {values} from "./cns-reports";
import {searchTextIndex} from "./cns-search";

type Index=Map<Job,ReturnType<typeof values>>;
const records=new WeakMap<State,{ordinary?:Index;onward?:Index}>();
const texts=new WeakMap<Index,ReturnType<typeof searchTextIndex>>();
const suggestions=new WeakMap<State["rows"],ReturnType<typeof cnsDateDefaults>>();

// The source snapshots are immutable client responses. A new snapshot has a
// new identity; never return data computed for another state or user.
export function workspaceIndex(state:State,onward:boolean){
  let entry=records.get(state);
  if(!entry){entry={};records.set(state,entry);}
  const key=onward?"onward":"ordinary";
  let index=entry[key];
  if(!index){
    const podDate=onward?primaryPodDates(state):undefined;
    index=new Map(Object.values(state.jobs).filter(j=>j.active).map(j=>[j,values(j,state.settings,0,podDate)]));
    entry[key]=index;
  }
  return index;
}
export function workspaceSearch(index:Index){
  const cached=texts.get(index);
  if(cached)return cached;
  const result=searchTextIndex(index);
  texts.set(index,result);
  return result;
}
export function workspaceDateSuggestions(state:State){
  const cached=suggestions.get(state.rows);
  if(cached)return cached;
  const result=cnsDateDefaults(state);
  suggestions.set(state.rows,result);
  return result;
}
