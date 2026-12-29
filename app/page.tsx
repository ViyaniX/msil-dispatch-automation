"use client";

import dynamic from "next/dynamic";
import {Access} from "./access";

const CnsManagement=dynamic(()=>import("./cns-management"),{
  loading:()=> <div className="loading" role="status" aria-label="Loading TLI MSIL Digital"><div/><div/></div>,
});

export default function Home(){
  return <Access Workspace={CnsManagement}/>;
}
