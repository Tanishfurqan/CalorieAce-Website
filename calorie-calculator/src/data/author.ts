// Site owner details, confirmed by the owner. Used for the About page,
// the guide bylines and the Organization / Article structured data.
// Keep this to confirmed facts only (no degrees, employers or health credentials).
export const AUTHOR = {
  name: 'Tanish Furqan',
  aboutPath: '/about-us/',
  aboutUrl: 'https://calorieace.com/about-us/',
  links: [
    { label: 'GitHub', url: 'https://github.com/Tanishfurqan' },
    { label: 'LinkedIn', url: 'https://www.linkedin.com/in/tanish-furqan-476441272' },
    { label: 'Product Hunt', url: 'https://www.producthunt.com/@tanish_furqan1' },
  ],
} as const;

/** schema.org Person for JSON-LD */
export const AUTHOR_PERSON = {
  '@type': 'Person',
  name: AUTHOR.name,
  url: AUTHOR.aboutUrl,
  sameAs: AUTHOR.links.map((l) => l.url),
};
