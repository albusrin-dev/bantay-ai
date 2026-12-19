import "@fontsource-variable/inter/index.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./globals.css";
import "./dialogs.css";
export const metadata = {
  title: "BANTAY AI · Analysis workspace",
  description: "Every Statement. Every Evidence. Every Truth.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
