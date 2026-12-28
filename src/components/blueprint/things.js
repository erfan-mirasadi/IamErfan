// time = where the place starts on the path, stop = the best view of it, at = its spot on the plan
export const PLACES = [
  { id: "intro", name: "Gate", time: 0, stop: 0, at: [75, 286], side: "right" },
  { id: "Key", name: "Key", time: 0.6, stop: 1.15, at: [94, 22], side: "left" },
  { id: "Garden", name: "Garden", time: 1.3, stop: 2.3, at: [106, 46], side: "right" },
  { id: "Art", name: "Art", time: 3, stop: 3.4, at: [83, 207], side: "left" },
  { id: "GYM", name: "Gym", time: 4, stop: 4.5, at: [39, 180], side: "above" },
  { id: "laboratory", name: "Skills", time: 5.5, stop: 6.4, at: [157, 200], side: "above" },
  { id: "Workshop", name: "Workshop", time: 9, stop: 9.7, at: [110, 228], side: "right" },
  { id: "contact", name: "Contact", time: 9.9, stop: 9.99, at: [42, 219], side: "below" },
];

// Nuke and Maya open the same story
const VFX = {
  title: "VFX",
  text: [
    "Four years in visual effects, as a compositor and as a project manager. Nuke on one screen, Maya on the other.",
    "It taught me how light, depth and a camera really behave. You are walking through the result.",
  ],
};

// and so do the two JavaScript and Next.js stations
const WEB = {
  title: "Next.js",
  text: [
    "Next.js and JavaScript carry all of my work on the web, from the first sketch to the live site.",
    "Menu 3D, Sably, Voleryn Labs and the house you are standing in are all built with it.",
  ],
};

// node = name in the house model
export const THINGS = {
  Key: [
    {
      node: "doorLock",
      label: "Knock",
      title: "Hey traveler",
      text: ["It’s Erfan. Welcome to my life story.", "Access granted."],
    },
  ],
  Garden: [
    {
      node: "Plants",
      label: "Plants",
      zoom: 0.95,
      title: "Plants",
      text: [
        "That’s my plants. I keep it alive… somehow.",
        "Trees, mountains, fresh air: it’s my reset button. I believe life makes more sense when you’re close to the nature.",
      ],
    },
  ],
  Art: [
    {
      node: "setar",
      label: "Setar",
      title: "Setar",
      text: [
        "It’s a setar, a traditional Persian instrument. I don’t only write codes, I also express with my soul.",
        "That’s how I find peace in music. Code has logic, music has soul.",
      ],
    },
    {
      node: "tar",
      pin: [0, 842, -45], // millimeters from the bottom of its bowl: the box with the pegs, so the bowl stays free
      label: "Tar",
      zoom: 1.45,
      side: "left",
      title: "Tar",
      text: [
        "The louder cousin of the setar: two bowls carved from mulberry wood, two skins as thin as paper, six strings.",
        "Go ahead, run over the strings.",
      ],
    },
    {
      node: "Book",
      label: "Book",
      side: "left",
      title: "Book",
      text: [
        "Books are the cornerstone of how I perceive life.",
        "Every book I open feels like adding a new library to my brain.",
      ],
    },
  ],
  GYM: [
    {
      node: "Bike",
      pin: [1130, -120, 0], // millimeters from the rear axle: between the front spokes, also in sight on a phone
      label: "Bike",
      title: "Bike",
      text: ["Who needs therapy when you have a bike?", "Two wheels, endless possibilities. My best ideas happen at 30km/h."],
    },
    {
      node: "BodyBulding",
      label: "Weights",
      title: "Weights",
      text: [
        "This is where I debug my body. You break it down, then build it up.",
        "Pushing limits in training teaches me how to push limits in life.",
      ],
    },
  ],
  // from / to: where on the path the screen faces the camera
  laboratory: [
    { node: "ScreenNuke", label: "Nuke", from: 5.9, to: 6.75, ...VFX },
    { node: "ScreenMaya", label: "Maya", from: 6.75, to: 7.3, ...VFX },
    {
      node: "ScreenThree",
      label: "Three.js",
      from: 5.9,
      to: 6.75,
      title: "Three.js",
      text: [
        "This whole house runs on it: one camera path, light baked into every wall, and shaders I write by hand.",
        "The hard part is keeping it quick on a phone. That is the part I like.",
      ],
    },
    {
      node: "ScreenReact",
      label: "React",
      from: 6.3,
      to: 7.3,
      side: "left",
      title: "React",
      text: [
        "The way I build everything you can press, from this house to a restaurant’s kitchen screen.",
        "In Menu 3D one order shows up live for the guest, the waiter, the kitchen and the till.",
      ],
    },
    { node: "ScreenNext", label: "Next.js & JavaScript", from: 7.3, to: 7.95, ...WEB },
    { node: "ScreenNextLeft", label: "Next.js & JavaScript", from: 7.95, to: 9, ...WEB },
  ],
  Workshop: [
    {
      node: "Project_1",
      pin: [0.84, 0.8],
      label: "Menu 3D",
      zoom: 1.35,
      title: "Menu 3D",
      text: [
        "A QR menu where the dishes are real 3D scans. Guests turn the plate, set it on their own table and order.",
        "The waiter, the kitchen, the till and the owner see that order at the same moment. Next.js, Supabase and Three.js.",
      ],
      link: { name: "Visit menu-3d.com", url: "https://menu-3d.com" },
    },
    {
      node: "Project_2",
      pin: [0.93, 0.42],
      label: "Sably",
      title: "Sably",
      text: [
        "A modern platform to buy and manage digital subscriptions, with a full custom admin panel.",
        "Built with Next.js, Supabase, TanStack Query and Tailwind CSS.",
      ],
      link: { name: "Visit sably.ir", url: "https://www.sably.ir/" },
    },
    {
      node: "Project_3",
      pin: [0.9, 0.74],
      label: "Voleryn Labs",
      zoom: 1.35,
      title: "Voleryn Labs",
      text: [
        "Fire, smoke and explosions for VFX artists and compositors, simulated in real 3D right in the browser. Orbit it, direct it, place it in your own footage.",
        "Then take it to Nuke: multilayer EXR with fire, smoke, depth and motion vectors. Also video with alpha and flipbooks for games. Built on WebGPU.",
      ],
      link: { name: "Visit Voleryn Labs", url: "https://voleryn-labs.vercel.app/" },
    },
    {
      node: "Project_4",
      pin: [0.2, 0.12],
      label: "Paper Menu",
      side: "left",
      zoom: 1.2,
      title: "Paper Menu",
      text: [
        "The menu of a restaurant that does not exist, on paper that behaves like paper.",
        "You scroll: wine soaks through the sheet, the cover unfolds, light moves over the pages. Design and code by me, in React Three Fiber.",
      ],
      link: { name: "Visit Paper Menu", url: "https://velin-dor.vercel.app/", unlisted: true }, // only on its button, not in the search data
    },
    {
      node: "Project_5",
      pin: [0.18, 0.7],
      label: "Next one",
      side: "left",
      zoom: 1.35,
      title: "Next one",
      text: ["Project under construction. Actually it’s building in laboratory."],
    },
  ],
};

// what plays on the screens of the workshop: public/videos/<file>.mp4 and its still .webp
export const CLIPS = {
  Project_1: { file: "menu-3d", size: [720, 484] },
  Project_2: { file: "sably", size: [720, 432] },
  Project_3: { file: "voleryn-labs", size: [720, 490] },
  // the model shows the picture of this glass the wrong way round
  Project_4: { file: "paper-menu", size: [432, 708], mirrored: true },
  Project_5: { code: true }, // written live, see liveCode.js
};

export const CONTACT = [
  { name: "Upwork", url: "https://www.upwork.com/freelancers/erfanmirasadi/" },
  { name: "LinkedIn", url: "https://www.linkedin.com/in/erfan-mirasadi" },
  { name: "GitHub", url: "https://github.com/erfan-mirasadi" },
  { name: "Email", url: "mailto:erfan.mirasadi@gmail.com" },
];
