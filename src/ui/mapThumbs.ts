/**
 * Each map's picture, inside the game's code (v3 M31 playtest: pictures came late on a first
 * visit, since the menu rendered them itself): every menu shows them from its first frame,
 * no download and no rendering. `npm run thumbs` makes them from the maps' real scenes; a
 * test checks every map has one. Run it again after changing how a map looks.
 */
// One file per map; Skyline Hotel refreshed after the window-plane fix.
const files = import.meta.glob<string>('../assets/thumbs/*.jpg', {
  eager: true,
  query: '?inline',
  import: 'default',
});

export const MAP_THUMBS: ReadonlyMap<string, string> = new Map(
  Object.entries(files).map(([path, url]) => [
    path.slice(path.lastIndexOf('/') + 1, -'.jpg'.length),
    url,
  ]),
);
