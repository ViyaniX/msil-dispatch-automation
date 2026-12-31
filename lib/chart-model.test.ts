import {it,expect} from "vitest";
import {countSeries,movementSeries,sobChartSeries} from "./chart-model";
const months=[{target:10,actual:12,reports:1},{target:0,actual:7,reports:1},{target:0,actual:0,reports:0},{target:9,actual:5,reports:1}];
it("keeps true zero and missing official reports separate in Chart.js datasets",()=>{
  expect(sobChartSeries(months,"volume").target).toEqual([10,0,null,9]);
  expect(sobChartSeries(months,"volume").actual).toEqual([12,7,null,5]);
  expect(sobChartSeries(months,"attainment").value).toEqual([120,null,null,5/9*100]);
  expect(sobChartSeries(months,"attainment").reference).toEqual([100,100,100,100]);
  expect(sobChartSeries(months,"variance").value).toEqual([2,7,null,-4]);
});
it("preserves exact CNS counts and bucket ordering",()=>{
  expect(countSeries([{primary:[1,2],secondary:[1]},{primary:[],secondary:[]}])).toEqual({primary:[2,0],secondary:[1,0],total:[3,0]});
  expect(movementSeries([{created:[1],pending:[2,3]},{created:[],pending:[]}])).toEqual({created:[1,0],pending:[2,0]});
});
