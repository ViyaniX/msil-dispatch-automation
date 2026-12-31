import type { Metadata } from "next";
import {logoPath} from "./company-logo";
import "@fontsource-variable/inter/index.css";
import "./globals.css";
import "./responsive.css";
import "./digital.css";
import "./portal.css";
import "./workspace.css";
import "./suite.css";
import "./login-carrier-static.css";
import "./enterprise-access.css";


export const metadata: Metadata = {
  icons: {icon:logoPath},
  title: "TLI MSIL Digital",
  description: "MSIL CNS management at Transystem Logistics International",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
