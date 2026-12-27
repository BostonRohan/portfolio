import { musicRecap } from "../../data/wrappedMusic.ts";

export const chapters = [
  { slug: "opening", title: "Opening" },
  { slug: "music", title: "Music" },
  ...musicRecap.rankings.map(({ slug, title }) => ({ slug, title })),
  { slug: "watching", title: "Films & anime" },
  { slug: "fitness", title: "Fitness" },
  { slug: "trips", title: "Trips" },
  { slug: "projects", title: "Projects" },
  { slug: "people", title: "People" },
  { slug: "next-year", title: "Yearbook" },
];

export function chapterHref(index: number): string {
  return index === 0
    ? "/wrapped/preview/"
    : `/wrapped/preview/${chapters[index].slug}/`;
}
