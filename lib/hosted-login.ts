export function hostedLoginEmail(value:unknown):string|null {
  if(typeof value!=="string")return null;
  const input=value.trim().toLowerCase();
  if(!input||input.length>254)return null;
  const email=input.includes("@")?input:/^[a-z0-9][a-z0-9._-]{0,63}$/.test(input)?input+"@transystem.co.in":"";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&email.length<=254?email:null;
}

export function validHostedPassword(value:unknown):value is string {
  return typeof value==="string" && value.length>=12 && value.length<=256;
}
