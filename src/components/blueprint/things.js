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
  Workshop: [
    {
      node: "Project_1",
      label: "Movie Project",
      title: "Movie Project",
      text: [
        "A team project for a movie website you can subscribe to.",
        "Contributed on UI/UX and frontend, making the platform simple and fast.",
      ],
    },
    {
      node: "Project_2",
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
      label: "LumiLuxe",
      title: "LumiLuxe",
      text: [
        "A fashion website with elegance in every pixel.",
        "React, Vite and GSAP powering smooth UX with a golden aesthetic.",
      ],
      link: { name: "Visit lumiluxe.studio", url: "https://lumiluxe.studio/" },
    },
    {
      node: "Project_4",
      label: "Next one",
      side: "left",
      title: "Next one",
      text: ["Project under construction. Actually it’s building in laboratory."],
    },
  ],
};

export const CONTACT = [
  { name: "LinkedIn", url: "https://www.linkedin.com/in/erfan-mirasadi" },
  { name: "GitHub", url: "https://github.com/erfan-mirasadi" },
  { name: "Email", url: "mailto:erfan.mirasadi@gmail.com" },
];
