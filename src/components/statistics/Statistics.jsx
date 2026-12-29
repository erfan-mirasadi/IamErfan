import Script from "next/script";
import { GOOGLE } from "@/app/seo";
import LinkStatistics from "./LinkStatistics";

/**
 * Visitor statistics, for the house and for the pages. Last of all, so nothing waits for them.
 * The first script is tiny and only collects: a click before Google's own script is there is not lost.
 */
export default function Statistics() {
  const id = GOOGLE.analytics;
  if (!id) return null;
  return (
    <>
      <Script id="statistics" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];window.gtag=function(){dataLayer.push(arguments)};gtag("consent","default",{ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"});gtag("js",new Date());gtag("config","${id}");`}
      </Script>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${id}`} strategy="lazyOnload" />
      <LinkStatistics />
    </>
  );
}
