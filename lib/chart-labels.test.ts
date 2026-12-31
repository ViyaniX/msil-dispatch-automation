import {expect,it} from "vitest";
import {chartLabel,labelFits,positiveStack} from "./chart-labels";
it("formats labels without changing sign, precision or zero semantics",()=>{
  expect(chartLabel(-12.345,"variance")).toBe("-12.345");
  expect(chartLabel(12.5,"variance")).toBe("+12.5");
  expect(chartLabel(0,"value")).toBe("0");
  expect(chartLabel(100.2,"percent")).toBe("100.2%");
});
it("keeps crowded labels out of neighboring labels and outside the canvas",()=>{
  const bounds={left:0,right:100,top:0,bottom:100};
  const first={left:10,right:20,top:10,bottom:20};
  expect(labelFits(first,bounds,[])).toBe(true);
  expect(labelFits({...first,left:-1},bounds,[])).toBe(false);
  expect(labelFits({...first,left:21,right:30},bounds,[first])).toBe(false);
  expect(labelFits({...first,left:24,right:33},bounds,[first])).toBe(true);
});
it("totals only positive displayed stack segments, never missing data",()=>{
  expect(positiveStack([0,4,null,6,NaN,-2])).toBe(10);
  expect(positiveStack([null,0])).toBe(0);
});
