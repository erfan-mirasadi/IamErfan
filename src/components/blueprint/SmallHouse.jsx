/** The miniature in its corner as a picture, all of it real: on the pages around the house, and in the house
    where map/HouseMap.jsx is not there (yet). */
export default function SmallHouse() {
  return (
    <picture>
      <source media="(max-aspect-ratio: 4 / 5)" type="image/avif" srcSet="/maket/tall-corner.avif" />
      <source media="(max-aspect-ratio: 4 / 5)" srcSet="/maket/tall-corner.webp" />
      <source type="image/avif" srcSet="/maket/wide-corner.avif" />
      <img src="/maket/wide-corner.webp" alt="" />
    </picture>
  );
}
