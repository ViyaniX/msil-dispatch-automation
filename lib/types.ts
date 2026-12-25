export type Cluster = "BID" | "TVPB";

export interface DispatchRecord {
  id: number;
  cluster: Cluster;
  [key: string]: unknown;
  confirmed?: boolean;
  VIN_Number?: string;
  Invoice_Date?: string;
  Dispatch_Date?: string;
  CNS_Date?: string;
  CNS_Number?: string;
  Remarks?: string;
  "Exclusive Group"?: string;
  "DATE OF DELIVERY AS PER TT"?: string;
}

export type TripLinks={
  records: DispatchRecord[];
  matches: {id:number;values:string[];work?:Record<string,string>}[];
};
