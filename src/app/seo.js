import { CONTACT, THINGS } from "@/components/blueprint/things";

// What search engines and link previews get to know about the site. Nothing here is drawn.
export const SITE = "https://iamerfan.me";
// The two codes Google gives to the owner of the site. Empty: nothing of Google is loaded.
export const GOOGLE = {
  verification: "", // Search Console > HTML tag, only the text in content="..."
  analytics: "", // Analytics > Data stream > Measurement ID, "G-..."
};
export const HOUSE = "The House I Built.";
export const SUBTITLE = "An interactive autobiography by Erfan Mirasadi.";
// what it is comes before whose it is: people ask for "a 3D portfolio in Three.js", not for a name
export const TITLE = `${HOUSE} Immersive 3D Portfolio in Three.js & WebGL | Erfan Mirasadi`;
export const ABOUT =
  "An immersive 3D portfolio website you walk through: one house, one scroll, day and night. Built in Three.js, React Three Fiber and WebGL. Web Design Awards winner 2025.";
export const DESCRIPTION = `${SUBTITLE} ${ABOUT}`;
export const PREVIEW = {
  url: "/images/preview.jpg",
  width: 1200,
  height: 630,
  alt: "Inside the house, an immersive 3D portfolio in Three.js: a lab full of glowing screens, a round window, a setar and a book on the floor.",
};

export const KEYWORDS = [
  "3D portfolio",
  "3D portfolio website",
  "immersive 3D portfolio",
  "interactive 3D portfolio",
  "Three.js portfolio",
  "WebGL portfolio",
  "React Three Fiber portfolio",
  "Three.js website example",
  "WebGL website example",
  "immersive 3D website",
  "award-winning 3D portfolio",
  "immersive web experience",
  "Erfan Mirasadi",
  "iamerfan",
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
  description: text.join(" ").replaceAll("\n", " "),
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
      name: HOUSE,
      alternateName: ["The house: an immersive 3D portfolio in Three.js and WebGL", "Erfan Mirasadi's 3D portfolio"],
      url: SITE,
      image: `${SITE}${PREVIEW.url}`,
      description:
        `${SUBTITLE} An interactive 3D house on the web. The camera passes a black 1977 Trans Am and goes into the house. The visitor scrolls through the rooms, opens the things in them, watches projects play on the screens, plucks the strings of a Persian tar and switches between day and night.`,
      genre: ["Immersive 3D website", "Interactive 3D experience", "Portfolio"],
      about: ["3D portfolio", "Three.js", "React Three Fiber", "WebGL", "Scroll-driven storytelling"].map((name) => ({
        "@type": "Thing",
        name,
      })),
      keywords: TECHNIQUES.join(", "),
      isAccessibleForFree: true,
      creator: { "@id": `${SITE}/#erfan` },
      mainEntityOfPage: { "@id": `${SITE}/#page` },
      mentions: projects,
      discussionUrl: "https://discourse.threejs.org/t/cinematic-3d-house-three-js/89836",
      // the code is open, so it can be recommended as something to learn from
      hasPart: {
        "@type": "SoftwareSourceCode",
        name: "Source code of the 3D house",
        codeRepository: "https://github.com/erfan-mirasadi/IamErfan",
        programmingLanguage: ["JavaScript", "GLSL"],
        runtimePlatform: "WebGL",
        author: { "@id": `${SITE}/#erfan` },
      },
      award: "Web Design Awards winner 2025, Portfolio",
      // what others wrote about it
      subjectOf: [
        {
          "@type": "WebPage",
          name: "Erfan Mirasadi's Three.js and Theatre.js portfolio in the WebGPU.com showcase",
          url: "https://webgpu.com/showcase/erfan-mirasadis-three-js-theatre-js-portfolio/",
        },
        {
          "@type": "WebPage",
          name: "Portfolio winners 2025 of the Web Design Awards",
          url: "https://www.webdesignawards.io/winners/2025/portfolio",
        },
        {
          "@type": "WebPage",
          name: "Erfan Mirasadi at the Web Design Awards",
          url: "https://www.webdesignawards.io/nominees/erfan-mirasadi",
        },
      ],
    },
  ],
};
