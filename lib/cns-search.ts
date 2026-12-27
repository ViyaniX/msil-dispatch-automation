// Search helpers keep the existing case-insensitive, OR-based CNS matching.
export function searchTextIndex<T>(rows:ReadonlyMap<T,readonly unknown[]>):Map<T,string>{
  const index=new Map<T,string>();
  for(const [key,row] of rows)index.set(key,row.join(" ").toLowerCase());
  return index;
}
export function searchTermsFor(query:string,selected:readonly string[]):string[]{
  return (selected.length?selected:query?[query]:[]).map(term=>term.toLowerCase());
}
export function matchesSearch(text:string,terms:readonly string[]):boolean{
  return !terms.length||terms.some(term=>text.includes(term));
}
export function suggestionsFor(options:readonly string[],selected:readonly string[],query:string,open:boolean):string[]{
  if(!open)return [];
  const selectedTerms=new Set(selected),needle=query.trim().toLowerCase(),matches:string[]=[];
  for(const value of options){
    if(!selectedTerms.has(value)&&value.toLowerCase().includes(needle))matches.push(value);
    if(matches.length===30)break;
  }
  return matches;
}

// Reuse a collator rather than constructing locale options for every comparison.
const numericCollator=new Intl.Collator("en",{numeric:true});
export function compareCells(a:unknown,b:unknown):number{
  return typeof a==="number"&&typeof b==="number"?a-b:numericCollator.compare(String(a),String(b));
}
export function compareText(a:unknown,b:unknown):number{
  return numericCollator.compare(String(a),String(b));
}
export function valuePage<T>(values:readonly T[],page:number,size=100){
  const pages=Math.max(1,Math.ceil(values.length/size));
  const current=Math.max(0,Math.min(page,pages-1));
  return {pages,current,items:values.slice(current*size,(current+1)*size)};
}
