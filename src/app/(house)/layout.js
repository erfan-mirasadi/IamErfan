import { preload } from "react-dom";
import Statistics from "@/components/statistics/Statistics";
import { PAPER } from "@/components/blueprint/colors";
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
  themeColor: PAPER,
};

// A script that got lost on a weak connection is asked for again, and nobody else hears that it failed:
// React would give up and leave one line of error on an empty page, where the loading screen stood
const ASK_AGAIN = `addEventListener("error", (event) => {
  const lost = event.target;
  if (!lost.src?.includes("/_next/")) return;
  event.stopImmediatePropagation();
  const script = document.createElement("script");
  script.src = lost.getAttribute("src");
  script.dataset.tries = Number(lost.dataset.tries ?? 0) + 1;
  setTimeout(() => document.head.append(script), Math.min(500 * 2 ** script.dataset.tries, 8000));
}, true)`;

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
        <script dangerouslySetInnerHTML={{ __html: ASK_AGAIN }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
      </head>
      {/* a finger that rests on the house would select all of its text version */}
      <body className="pointer-coarse:select-none">
        {children}
        <Statistics />
      </body>
    </html>
  );
}
