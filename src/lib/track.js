/** Tells Google Analytics what a visitor did. Nothing happens while it is switched off (GOOGLE in seo.js). */
export function track(name, details) {
  window.gtag?.("event", name, details);
}

const LINKS = [
  ["upwork.com", "upwork_click"],
  ["mailto:", "email_click"],
  ["linkedin.com", "linkedin_click"],
  ["github.com", "github_click"],
];

/** Every link that leads out of the site, wherever it stands. */
export function trackLinks() {
  const onClick = (e) => {
    const link = e.target.closest?.("a[href]");
    if (!link || link.origin === window.location.origin) return;
    const [, name] = LINKS.find(([part]) => link.href.includes(part)) ?? [null, "project_visit"];
    track(name, { link_url: link.protocol === "mailto:" ? "mailto" : link.href, from: window.location.pathname });
  };
  document.addEventListener("click", onClick);
  return () => document.removeEventListener("click", onClick);
}
