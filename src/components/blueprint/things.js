// time = where the place starts on the path, stop = the best view of it, at = its spot on the plan
export const PLACES = [
  { id: "intro", name: "Outside", time: 0, stop: 0, at: [46, 464], side: "right" },
  { id: "Key", name: "Door", time: 0.6, stop: 1.15, at: [94, 22], side: "left" },
  { id: "Garden", name: "Garden", time: 1.3, stop: 2.3, at: [106, 46], side: "right" },
  { id: "Art", name: "Art", time: 3, stop: 3.4, at: [83, 207], side: "left" },
  { id: "GYM", name: "Gym", time: 4, stop: 4.5, at: [39, 180], side: "above" },
  { id: "laboratory", name: "Lab", time: 5.5, stop: 6.4, at: [157, 200], side: "above" },
  { id: "Workshop", name: "Workshop", time: 9, stop: 9.7, at: [110, 228], side: "right" },
  { id: "contact", name: "Contact", time: 9.9, stop: 9.99, at: [42, 219], side: "below" },
];

// Nuke and Maya open the same story
const VFX = {
  title: "Before the browser.",
  text: [
    "I spent four years in visual effects, working as a compositor and project manager.",
    "Back then, I decided where the camera moved and when.",
    "Now you do.",
  ],
  making: true, // with the button that takes the house apart, see takeApart.js
};

// and so do the two JavaScript and Next.js stations
const WEB = {
  title: "Behind the scenes.",
  text: ["I use Next.js to turn experiments into working products, complete with accounts, dashboards and real-time data."],
};

// node = name in the house model, text = one string per paragraph, \n starts a new line inside of it
export const THINGS = {
  Key: [
    {
      node: "doorLock",
      label: "Door",
      title: "Make yourself at home.",
      text: ["I’m Erfan, a creative developer.", "I needed a place to show my work.\nI got a little carried away."],
    },
  ],
  Garden: [
    {
      node: "Plants",
      label: "Plants",
      zoom: 0.95,
      title: "A little green.",
      text: [
        "I spend most of my day looking at pixels.",
        "Whenever I can, I trade them for mountains, trees and a little silence.",
      ],
    },
  ],
  Art: [
    {
      node: "setar",
      with: "tar", // they lie side by side and open together
      label: "Tar & Setar",
      // two thin necks far away: from end to end, in the space of each node. Close to that line is close enough
      grip: { tar: [[0, 60, 0], [0, 870, 0]], setar: [[0, 0, 0.8], [0, 0, -8.3]] },
      // where one sits to play: in front of the tar and above it, the setar lies behind. Millimeters in the
      // space of the tar: the eye, what it looks at, how much of it it sees, and the strings one can try
      stand: { by: "tar", eye: [-400, 170, 820], at: [70, 400, 0], reach: 350, play: [0, 215, 17] },
      title: "Tar & Setar",
      text: [
        "In Persian music, an instrument can answer a singer.",
        "Sometimes it repeats the melody. Sometimes it has something of its own to say.",
      ],
      invite: "Try the strings.",
    },
    {
      node: "Book",
      label: "Book",
      side: "left",
      title: "Walden.",
      text: [
        "Henry David Thoreau built a small house in the woods to see how little he really needed.",
        "I built mine in a browser.",
      ],
    },
  ],
  GYM: [
    {
      node: "Bike",
      pin: [1130, -120, 0], // millimeters from the rear axle: between the front spokes, also in sight on a phone
      label: "Bike",
      title: "30 km/h.",
      text: ["Somewhere between the open road and the next climb, I usually figure out what I couldn’t solve at my desk."],
    },
    {
      node: "BodyBulding",
      label: "Weights",
      title: "One more rep.",
      text: ["I like having one part of my day where progress is measured in kilograms."],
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
      title: "You’re standing in it.",
      text: [
        "Every reflection, every shadow and every turn of the camera lives inside this browser.",
        "My favourite challenge is making it all run smoothly on a phone.",
      ],
      making: true,
    },
    {
      node: "ScreenReact",
      label: "React",
      from: 6.3,
      to: 7.3,
      side: "left",
      title: "Behind every interaction.",
      text: [
        "React connects what you do to what happens next, from opening this panel to sending an order to a restaurant kitchen.",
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
        "See it before you order it.",
        "A restaurant menu built from real 3D scans. Rotate a dish, place it on your table in AR and send your order straight to the kitchen.",
        "Built with Three.js, Next.js and Supabase.",
      ],
      link: { name: "Visit menu-3d.com", url: "https://menu-3d.com" },
    },
    {
      node: "Project_2",
      pin: [0.93, 0.42],
      label: "Sably",
      title: "Sably",
      text: [
        "Behind the storefront.",
        "A digital subscription platform I built from both sides, from the customer storefront to the dashboard that runs it.",
        "Built with Next.js, Supabase, TanStack Query and Tailwind CSS.",
      ],
      link: { name: "Visit sably.ir", url: "https://www.sably.ir/" },
    },
    {
      node: "Project_3",
      pin: [0.9, 0.74],
      slim: [0.6, 0.74], // on a phone the right side of the screen is outside the page
      label: "Voleryn Labs",
      zoom: 1.35,
      title: "Voleryn Labs",
      text: [
        "Fire, under your direction.",
        "A browser-based VFX studio for simulating fire, smoke and explosions in real time. Direct the camera and export multilayer EXRs for compositing in Nuke.",
        "Powered by WebGPU.",
      ],
      link: { name: "Visit Voleryn Labs", url: "https://voleryn-labs.vercel.app/" },
    },
    {
      node: "Project_4",
      pin: [0.2, 0.12],
      label: "Velin Dor Luxury Menu",
      side: "left",
      zoom: 1.2,
      title: "Velin Dor Luxury Menu",
      rows: ["Velin Dor", "Luxury Menu"], // how it breaks, the size of the letters comes from it
      text: [
        "A luxury restaurant menu, on digital paper that feels real. Wine seeps into the page, the cover unfolds, and light follows every crease.",
        "Designed and developed by me using React Three Fiber.",
      ],
      link: { name: "Visit Velin Dor Luxury Menu", url: "https://velin-dor.vercel.app/", unlisted: true }, // only on its button, not in the search data
    },
    {
      node: "Project_5",
      pin: [0.18, 0.7],
      label: "Next one",
      side: "left",
      zoom: 1.35,
      title: "Your project?",
      text: ["I’ve left one screen empty.", "Let’s put something interesting on it."],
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

// "See how I built this house", step by step (takeApart.js). # is how many triangles there are
export const MAKING = [
  { name: "Wireframe", text: "# triangles, and nothing else yet." },
  { name: "Clay render", text: "One grey material and one lamp. If a shape is wrong, it shows here." },
  { name: "Ambient occlusion", text: "How much of the room every spot can see. Corners see the least." },
  { name: "Baked lighting", text: "Path traced once, stored in the surfaces. Only the sun is live." },
  { name: "Materials", text: "Colour, grain, and what every surface reflects." },
  { name: "Final render", text: "Exposure, haze, glow and film grain. The compositor in me does the rest." },
];

export const CONTACT = [
  { name: "Upwork", url: "https://www.upwork.com/freelancers/erfanmirasadi/" },
  { name: "LinkedIn", url: "https://www.linkedin.com/in/erfan-mirasadi" },
  { name: "GitHub", url: "https://github.com/erfan-mirasadi" },
  { name: "Email", url: "mailto:erfan.mirasadi@gmail.com" },
];
