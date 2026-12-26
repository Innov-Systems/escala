import localFont from "next/font/local";
import "./globals.css";
import Shell from "@/components/Shell";
const inter = localFont({
  src: "../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
});
export const metadata = { title: "Prime Escalas | Posto Atlântic" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className={inter.className}>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
