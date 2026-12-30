import { preload } from "react-dom";
import Statistics from "@/components/statistics/Statistics";
import { BASICS, DESCRIPTION, HOUSE, JSON_LD, KEYWORDS, PREVIEW, SITE, TITLE } from "../seo";
import "../globals.css";

export const metadata = {
  ...BASICS,
  title: { default: TITLE, template: "%s | Erfan Mirasadi" },
  description: DESCRIPTION,
  keywords: KEYWORDS,
  alternates: { canonical: SITE },
  openGraph: {
    title: HOUSE,
    description: DESCRIPTION,
    type: "website",
    url: SITE,
    locale: "en_US",
    siteName: "Erfan Mirasadi",
    images: [PREVIEW],
  },
  twitter: {
    card: "summary_large_image",
    title: HOUSE,
    description: DESCRIPTION,
    images: [PREVIEW],
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#38373a",
};

export default function RootLayout({ children }) {
  // the font of the big titles and the loading screen, fetched right away
  preload("/fonts/anybody-latin.woff2", {
    as: "font",
    type: "font/woff2",
    crossOrigin: "anonymous",
  });

  return (
    <html lang="en">
      <head>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
      </head>
      <body>
        {children}
        <Statistics />
      </body>
    </html>
  );
}
