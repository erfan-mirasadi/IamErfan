# Submissions of the site

Texts and pictures for the forms. Nothing here is sent by itself: the last click and every payment belong to Erfan.

| | |
| --- | --- |
| Name | The House I Built. |
| Address | https://iamerfan.me |
| Made by | Erfan Mirasadi, design and development, one person |
| Email | erfan.mirasadi@gmail.com |
| Links | https://www.linkedin.com/in/erfan-mirasadi, https://github.com/erfan-mirasadi, https://www.upwork.com/freelancers/erfanmirasadi/ |
| Country | not on the site, ask Erfan |
| Category | Portfolio |
| Tags | 3D, WebGL, Three.js, React, Next.js, GLSL, Portfolio, Storytelling, Scrolling, Sound, Animation, Interaction Design |
| Awards, only where a form asks for them | Web Design Awards winner 2025, Portfolio |

## Descriptions

**One line (73 characters)**

> A 3D house you walk through by scrolling, by day or by night, in Three.js

**Short (about 230 characters)**

> A portfolio you walk through. One house, one scroll: past a black Trans Am in the yard, through a round window and on to the workshop, where the projects play on the screens. Touch something, and the house turns into its own drawing.

**Long**

> The House I Built is the portfolio of Erfan Mirasadi, a creative front-end developer who comes from visual effects. It is one continuous 3D place. Scrolling walks a camera from the yard into the house and through its rooms, and the things in them tell their stories when you press them.
>
> The house starts as an architect's drawing. A pen draws it while its textures are still loading, then a wave of light makes it real. The same drawing comes back whenever you open something: the room turns into lines, and the thing you touched stays real. All of it is one post-processing pass that reads the depth buffer, without a second render of the scene.
>
> The light is path traced, once for the day and once for the lamps, and the page mixes the two. The house follows the clock of the visitor, and a small clock of light turns day into night. The strings of the tar can be played.
>
> Built with Three.js, React Three Fiber, GLSL, Theatre.js, Next.js and Blender.

## Credits a form may ask for

- Design and development: Erfan Mirasadi
- Car: parts of "1970 Pontiac Firebird Trans Am" by everhard, CC BY 4.0, changed
- Tar: played by Erfan Hessampour, Berklee BISA, CC BY 4.0, edited

## Awwwards

https://www.awwwards.com/submit/ , 65 USD for one site (page read through a search on 2026-12-29, confirm it there). The thumbnail is 1600 x 1200. A draft can be changed, a site under review can not. Videos are recommended: a screen recording from a real graphics card is still missing.

Pictures: `awwwards-*.jpg`

## CSS Design Awards

https://www.cssdesignawards.com/submit , 50 USD (read the same way). One person is a tier of its own, for the same price. The screenshot is 1068 x 646, jpg, at most 150 KB.

Picture: `cssda.jpg`

## Codrops

An idea for an article goes through https://tympanus.net/codrops/contact/ . They write there that sending something is no promise. The article is already on the site, and an older guide of theirs asks for articles that are published nowhere else, so the message says it.

> **Subject:** Article idea: turning a 3D scene into its own blueprint with one depth pass
>
> Hi Codrops team,
>
> I'm Erfan, a creative front-end developer who came from visual effects compositing. My portfolio is a 3D house (https://iamerfan.me), and when you touch something in it, the whole room turns into a line drawing while the thing you touched stays real.
>
> It is one post-processing effect in Three.js that works from the depth buffer, with no second render of the scene:
>
> - outlines from the second derivative of the raw depth, so flat surfaces stay clean at any angle
> - normals put together from depth alone, for shade and measuring lines
> - a wave that travels through the room in world space and not over the screen
> - round lenses that melt together, and one object that stays real through an unused alpha channel
>
> I wrote it up on my own site: https://iamerfan.me/writing/wireframe-transition-post-processing-shader/ . Since it is already published there, I would not send you a copy. I can write a hands-on tutorial for Codrops instead, with a small standalone demo and its source, that builds the effect step by step.
>
> Would that be interesting for you?
>
> Erfan

Codrops Discover, https://tympanus.net/codrops/discover-guidelines/ , is a second way and free for personal projects. It wants a text of about 1,000 words in the third person, a logo of at least 128 x 128, a cover of at least 1200 x 628 and one entry per site. Whether it takes a portfolio is not said there, ask first.

- Name: The House I Built
- Tagline (40 to 80 characters): the one line above
- Logo: `public/icons/apple-touch-icon.png`
- Cover: `codrops-cover.jpg`

## The pictures

Taken from the house as it is on main on 2026-12-29 (commit 74f5447), at 14:00 and 22:00 on the clock of the visitor, always in full sharpness and without the interface. The older `docs/*.jpg` and `public/images/preview.jpg` still show the old bicycle, no tar and the old colours, so they do not belong into a form.

`preview-proposal.jpg` is 1200 x 630 and could replace `public/images/preview.jpg`, the picture a link to the front page shows. Then `PREVIEW.alt` in `src/app/seo.js` has to change with it.
