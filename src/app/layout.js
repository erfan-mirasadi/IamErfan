import { preload } from "react-dom";
import Script from "next/script";
import { DESCRIPTION, GOOGLE, HOUSE, JSON_LD, KEYWORDS, PREVIEW, SITE, TITLE } from "./seo";
import "./globals.css";

export const metadata = {
  metadataBase: new URL(SITE),
  title: { default: TITLE, template: "%s | Erfan Mirasadi" },
  description: DESCRIPTION,
  keywords: KEYWORDS,
  applicationName: "Erfan Mirasadi",
  authors: [{ name: "Erfan Mirasadi", url: SITE }],
  creator: "Erfan Mirasadi",
  publisher: "Erfan Mirasadi",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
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
  icons: {
    icon: [
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-48.png", sizes: "48x48", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  manifest: "/site.webmanifest",
  ...(GOOGLE.verification && { verification: { google: GOOGLE.verification } }),
  category: "technology",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#38373a",
};

/** Visitor statistics. Last of all, so the house never waits for them. */
function Analytics({ id }) {
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${id}`} strategy="lazyOnload" />
      <Script id="analytics" strategy="lazyOnload">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag("js",new Date());gtag("config","${id}");`}
      </Script>
    </>
  );
}

export default function RootLayout({ children }) {
  // the font of the big titles and the floor plan, fetched right away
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
        {GOOGLE.analytics && <Analytics id={GOOGLE.analytics} />}
      </body>
    </html>
  );
}
