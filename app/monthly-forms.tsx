import type {Log} from "../lib/cns-model";

export function ImportStats({log}:{log:Log}){
  if(!log.reason.startsWith("{"))return null;
  const stats=JSON.parse(log.reason);
  return <div className="mo-info"><b>{stats.period}</b> · {stats.changed} changed · {stats.invalid} invalid · {stats.missing} missing or invalid VIN · {stats.repeated} repeated VIN · {stats.cross} cross-origin · {stats.manual} manually edited
    <div>Review the import results and Mismatch Report for relevant CNS issues.</div></div>;
}
