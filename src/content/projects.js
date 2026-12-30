// The projects, in the order of the work page. The text of each one is work/<id>.mdx
export const PROJECTS = [
  {
    id: "3d-house",
    name: "The House I Built",
    title: "The House I Built: an Interactive Three.js Portfolio",
    description:
      "Case study of iamerfan.me: a house you walk through by scrolling, with baked light for day and night, a live drawing shader and a first picture that does not wait for the rooms.",
    lead: "My portfolio is a house. You scroll past a Trans Am, go inside and walk from room to room. At night the lamps are on.",
    short: "My portfolio is a house. You scroll past a Trans Am, go inside and walk from room to room.",
    facts: {
      "What I did": "Everything on the web side: light, shaders, camera path, sound, interface, loading",
      "Built with": "Three.js, React Three Fiber, GLSL, Theatre.js, Next.js, Blender",
    },
    picture: "house-art",
    alt: "The living room of the house: a book and a tar on the floor, a round window, a desk full of screens.",
    link: { name: "Walk into the house", url: "/" },
    code: "https://github.com/erfan-mirasadi/IamErfan",
  },
  {
    id: "menu-3d",
    name: "Menu 3D",
    title: "Menu 3D: a Restaurant Menu with Real 3D Dishes",
    description:
      "Case study of Menu 3D: guests scan a QR code, turn the real dish in 3D, set it on their table in AR and order. The waiter, the kitchen and the till see the order at the same moment.",
    lead: "Guests scan a code, turn the plate, set it on their own table and order. The waiter, the kitchen and the till see that order at the same moment.",
    short: "A QR menu where the dishes are real 3D scans. Guests turn the plate, set it on their table and order.",
    facts: {
      "What I did": "Product, design and code, from the 3D dishes to the kitchen screen",
      "Built with": "Next.js, React, Three.js, Supabase, KTX2, WebAR",
    },
    picture: "menu-3d",
    alt: "The front page of Menu 3D with a dish that can be turned.",
    link: { name: "Visit menu-3d.com", url: "https://menu-3d.com" },
  },
  {
    id: "voleryn-labs",
    name: "Voleryn Labs",
    title: "Voleryn Labs: Fire and Smoke Simulated in WebGPU",
    description:
      "Case study of Voleryn Labs: a fluid solver in WebGPU compute shaders that simulates fire, smoke and explosions in the browser and exports multilayer EXR for Nuke.",
    lead: "Fire, smoke and explosions for visual effects artists, simulated in real 3D in the browser. Then they leave as multilayer EXR for Nuke.",
    short: "Fire, smoke and explosions, simulated in real 3D in the browser. Then they leave as multilayer EXR for Nuke.",
    facts: {
      "What I did": "The solver, the renderer, the export and the interface",
      "Built with": "WebGPU, WGSL compute shaders, Next.js, React",
    },
    picture: "voleryn-labs",
    alt: "The studio of Voleryn Labs: an explosion in the middle, and its controls beside it.",
    link: { name: "Visit Voleryn Labs", url: "https://voleryn-labs.vercel.app/" },
  },
  {
    id: "sably",
    name: "Sably",
    title: "Sably: a Persian Shop for Digital Subscriptions",
    description:
      "Case study of Sably: a right to left shop for digital subscriptions whose prices follow a moving exchange rate on their own, with an admin panel behind it.",
    lead: "One place to buy and manage digital subscriptions, in Persian. Prices follow a moving exchange rate on their own.",
    short: "One place to buy and manage digital subscriptions, in Persian, with prices that follow the exchange rate on their own.",
    facts: {
      "What I did": "Design and code of the shop and of the admin panel behind it",
      "Built with": "Next.js, Supabase, TanStack Query, Tailwind CSS",
    },
    picture: "sably",
    alt: "The front page of Sably, a dark shop in Persian that reads from right to left.",
    link: { name: "Visit sably.ir", url: "https://www.sably.ir/" },
  },
  {
    id: "velin-dor-luxury-menu",
    name: "Velin Dor Luxury Menu",
    rows: ["Velin Dor", "Luxury Menu"], // on the work page
    title: "Velin Dor Luxury Menu: a Scroll Story on Real Looking Paper",
    description:
      "Case study of the Velin Dor Luxury Menu: a restaurant menu on paper that behaves like paper. Wine soaks through the sheet, the cover unfolds, light moves over the pages.",
    lead: "A luxury restaurant menu on paper that behaves like paper. You scroll, wine soaks through the sheet and the cover unfolds.",
    short: "A luxury restaurant menu on paper that behaves like paper.",
    facts: {
      "What I did": "Idea, design and code",
      "Built with": "React Three Fiber, GLSL, Next.js",
    },
    picture: "paper-menu",
    alt: "The unfolded menu of Velin Dor with a drawing of a dish, lit from the side.",
    // only on its button, not in the search data (blueprint/things.js)
    link: { name: "Visit Velin Dor Luxury Menu", url: "https://velin-dor.vercel.app/", unlisted: true },
  },
];
