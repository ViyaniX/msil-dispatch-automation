import {it,expect} from "vitest";
import {sobChartAxis,sobChartValues,chartPosition} from "./sob-chart";
const m=(target:number,actual:number,reports=1)=>({target,actual,reports});
it("uses shared readable ticks, preserves volume and distinguishes missing reports",()=>{
  const axis=sobChartAxis([m(10,43),m(0,0,0),m(12.5,2)],"volume");
  expect(axis.min).toBe(0);expect(axis.max).toBeGreaterThanOrEqual(43);
  expect(axis.ticks[0]).toBe(0);expect(axis.ticks.at(-1)).toBe(axis.max);
  expect(sobChartValues(m(12.5,2),"volume")).toEqual([12.5,2]);
  expect(sobChartValues(m(0,0,0),"volume")).toEqual([]);
});
it("uses a 100% reference and never invents an attainment denominator",()=>{
  const axis=sobChartAxis([m(20,10),m(0,30)],"attainment");
  expect(axis.max).toBeGreaterThanOrEqual(100);
  expect(sobChartValues(m(20,10),"attainment")).toEqual([50]);
  expect(sobChartValues(m(0,30),"attainment")).toEqual([]);
});
it("shows both negative and positive variance against a common true zero",()=>{
  const axis=sobChartAxis([m(20,10),m(20,30)],"variance");
  expect(axis.min).toBeLessThanOrEqual(-10);expect(axis.max).toBeGreaterThanOrEqual(10);
  expect(chartPosition(-10,axis)).toBeLessThan(chartPosition(0,axis));
  expect(chartPosition(10,axis)).toBeGreaterThan(chartPosition(0,axis));
  expect(sobChartValues(m(20,10),"variance")).toEqual([-10]);
});
