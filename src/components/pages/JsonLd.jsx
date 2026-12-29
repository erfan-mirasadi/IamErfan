/** Facts for search engines. `<` is written so that no text can end the script. */
export default function JsonLd({ graph }) {
  const text = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: text }} />;
}
