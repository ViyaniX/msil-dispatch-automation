import Image from "next/image";

export const logoPath="/transystem.png";

export function CompanyLogo(){
  return <Image className="company-logo" src={logoPath} alt="Transystem" width={1448} height={1086} unoptimized loading="eager"/>;
}
