import { CONTACT, THINGS } from "@/components/blueprint/things";

// What search engines and link previews get to know about the site. Nothing here is drawn.
export const SITE = "https://iamerfan.me";
// The two codes Google gives to the owner of the site. Empty: nothing of Google is loaded.
export const GOOGLE = {
  verification: "", // Search Console > HTML tag, only the text in content="..."
  analytics: "", // Analytics > Data stream > Measurement ID, "G-..."
};
export const TITLE = "Erfan Mirasadi | Immersive 3D Portfolio, Three.js Developer";
export const DESCRIPTION =
  "Walk through an immersive 3D house: the interactive portfolio of Erfan Mirasadi, creative front-end developer. Built with Three.js, React and WebGL.";
export const PREVIEW = {
  url: "/images/preview.jpg",
  width: 1200,
  height: 630,
  alt: "Inside the 3D house: a lab full of glowing screens, and a round window with the sea behind it.",
};

export const KEYWORDS = [
  "Erfan Mirasadi",
  "iamerfan",
  "immersive 3D website",
  "immersive web experience",
  "interactive 3D portfolio",
  "3D portfolio website",
  "creative developer",
  "creative front-end developer",
  "Three.js developer",
  "React Three Fiber developer",
  "WebGL developer",
  "Next.js developer",
  "React developer",
  "GLSL shaders",
  "Theatre.js scroll animation",
  "scroll-driven 3D storytelling",
  "Blender for the web",
  "freelance Three.js developer",
  "VFX compositor",
  "Nuke compositor",
];

const TECHNIQUES = [
  "Three.js",
  "React Three Fiber",
  "WebGL",
  "GLSL shaders",
  "Theatre.js camera path driven by scroll",
  "Baked global illumination",
  "Real-time line drawing (edge detection) shader",
  "Post-processing with bloom and ACES tone mapping",
  "Day and night lighting from the visitor's local time",
  "Draco compressed glTF",
  "Video textures",
  "Next.js",
  "React",
  "Blender",
];

const projects = THINGS.Workshop.filter(({ link }) => link && !link.unlisted).map(({ title, text, link }) => ({
  "@type": "WebSite",
  name: title,
  url: link.url,
  description: text.join(" "),
  creator: { "@id": `${SITE}/#erfan` },
}));

export const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Person",
      "@id": `${SITE}/#erfan`,
      name: "Erfan Mirasadi",
      url: SITE,
      image: `${SITE}${PREVIEW.url}`,
      jobTitle: "Creative Front-end Developer",
      // open for freelance work
      makesOffer: {
        "@type": "Offer",
        url: CONTACT.find(({ name }) => name === "Upwork").url,
        itemOffered: { "@type": "Service", name: "Immersive 3D websites and front-end development" },
      },
      description:
        "Creative front-end developer for immersive 3D web experiences, with four years in visual effects as a compositor and project manager.",
      knowsAbout: [
        "Three.js",
        "React Three Fiber",
        "WebGL",
        "GLSL",
        "WebGPU",
        "Next.js",
        "React",
        "JavaScript",
        "Blender",
        "Visual effects",
        "Compositing",
        "Nuke",
        "Autodesk Maya",
      ],
      sameAs: CONTACT.filter(({ url }) => url.startsWith("https")).map(({ url }) => url),
    },
    {
      "@type": "WebSite",
      "@id": `${SITE}/#site`,
      name: "Erfan Mirasadi",
      alternateName: "iamerfan.me",
      url: SITE,
      inLanguage: "en",
      publisher: { "@id": `${SITE}/#erfan` },
    },
    {
      "@type": "ProfilePage",
      "@id": `${SITE}/#page`,
      url: SITE,
      name: TITLE,
      description: DESCRIPTION,
      inLanguage: "en",
      isPartOf: { "@id": `${SITE}/#site` },
      primaryImageOfPage: { "@type": "ImageObject", url: `${SITE}${PREVIEW.url}`, width: 1200, height: 630 },
      mainEntity: { "@id": `${SITE}/#erfan` },
    },
    {
      "@type": "CreativeWork",
      "@id": `${SITE}/#house`,
      name: "The house: an immersive 3D portfolio",
      url: SITE,
      image: `${SITE}${PREVIEW.url}`,
      description:
        "An interactive 3D house on the web. The visitor scrolls through its rooms, opens the things in them, watches projects play on the screens and switches between day and night.",
      genre: ["Interactive 3D experience", "Portfolio"],
      keywords: TECHNIQUES.join(", "),
      isAccessibleForFree: true,
      creator: { "@id": `${SITE}/#erfan` },
      mainEntityOfPage: { "@id": `${SITE}/#page` },
      mentions: projects,
      award: "Web Design Awards nominee",
      // what others wrote about it
      subjectOf: [
        {
          "@type": "WebPage",
          name: "Erfan Mirasadi's Three.js and Theatre.js portfolio in the WebGPU.com showcase",
          url: "https://webgpu.com/showcase/erfan-mirasadis-three-js-theatre-js-portfolio/",
        },
        {
          "@type": "WebPage",
          name: "Erfan Mirasadi, nominee at the Web Design Awards",
          url: "https://www.webdesignawards.io/nominees/erfan-mirasadi",
        },
      ],
    },
  ],
};
