import { readFileSync } from 'fs';

// MusicBrainz user tags mix honest genres with country/demonym and collection
// noise ("british", "uk", "seen live", "favorites"); the word cloud should only
// show genre-level words, so those are dropped.
const NOISE_TAGS = new Set([
  'british', 'english', 'american', 'usa', 'us', 'uk', 'scottish', 'welsh', 'irish',
  'canadian', 'australian', 'new zealand', 'nz', 'german', 'french', 'spanish',
  'italian', 'portuguese', 'brazilian', 'mexican', 'dutch', 'belgian', 'swedish',
  'norwegian', 'finnish', 'danish', 'icelandic', 'polish', 'czech', 'slovak',
  'hungarian', 'romanian', 'bulgarian', 'greek', 'turkish', 'russian', 'ukrainian',
  'belarusian', 'lithuanian', 'latvian', 'estonian', 'croatian', 'serbian',
  'slovenian', 'bosnian', 'albanian', 'israeli', 'lebanese', 'egyptian', 'moroccan',
  'nigerian', 'ghanaian', 'kenyan', 'south african', 'indian', 'pakistani',
  'chinese', 'japanese', 'korean', 'taiwanese', 'thai', 'vietnamese', 'indonesian',
  'malaysian', 'filipino', 'philippine', 'singaporean', 'argentinian', 'chilean',
  'colombian', 'peruvian', 'venezuelan', 'cuban', 'jamaican', 'puerto rican',
  'britannique', 'francais', 'deutsch', 'espanol', 'italiano', 'norsk', 'svensk',
  'suomi', 'polski',
  'seen live', 'live', 'favorites', 'favourites', 'favorite', 'favourite', 'want',
  'wanted', 'owned', 'albums i own', 'collection', 'vinyl', 'cd', 'cassette',
  'compilation', 'spotify', 'youtube', 'itunes', 'downloaded', 'instrumental',
  'male vocalists', 'female vocalists', 'vocalists', 'vocalist',
  'duo', 'trio', 'solo', 'band', 'group', 'male', 'female',
]);

// Apple labels genres as "Hip-Hop/Rap"; MusicBrainz calls the same thing
// "hip hop". Canonicalising both means a genre is one word in the cloud.
const GENRE_ALIASES = new Map([
  ['hip hop rap', 'hip hop'],
  ['rap', 'hip hop'],
  ['r and b soul', 'r and b'],
  ['rhythm and blues', 'r and b'],
  ['rhythm and blues music', 'r and b'],
  ['rnb', 'r and b'],
  ['electronica', 'electronic'],
  ['drum n bass', 'drum and bass'],
  ['dnb', 'drum and bass'],
]);

/**
 * Lowercases a genre and applies the alias table so the same genre from two
 * providers becomes one word.
 */
export function canonicalGenreName(name) {
  const base = String(name || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return GENRE_ALIASES.get(base) || base;
}

/**
 * True for tags that are not genres: nationalities, countries, decades and
 * collection/vocalist tags.
 */
export function isNoiseTag(name) {
  const value = canonicalGenreName(name);
  if (!value) return true;
  if (NOISE_TAGS.has(value)) return true;
  return /^(19|20)?\d0s$/.test(value);
}

// Official MusicBrainz genre vocabulary (a snapshot of /ws/2/genre/all). User
// tags are only kept when they name a real genre, which drops free-form noise
// such as "warp", "japan" or "the lost generation" that no denylist could list.
const GENRE_VOCABULARY = new Set(
  JSON.parse(
    readFileSync(new URL('./musicbrainz-genres.json', import.meta.url), 'utf-8')
  ).map((name) => canonicalGenreName(name))
);

/**
 * True when a MusicBrainz user tag names a real genre.
 */
export function isGenreTag(name) {
  if (isNoiseTag(name)) return false;
  return GENRE_VOCABULARY.has(canonicalGenreName(name));
}

/**
 * Keeps the meaningful tags (noise dropped), deduplicated by canonical name,
 * heaviest first, and optionally restricts them to the genre vocabulary. The
 * vote count (`count`) is preserved: Jamiroquai's `acid jazz 11` must outrank
 * its `disco 1`, not tie with it.
 */
export function rankedTagsFromTags(tags, limit = 50, { requireGenre = false } = {}) {
  const byName = new Map();
  for (const tag of tags || []) {
    const name = typeof tag === 'string' ? tag : tag?.name;
    if (!name || isNoiseTag(name)) continue;
    if (requireGenre && !isGenreTag(name)) continue;
    const key = canonicalGenreName(name);
    if (!key) continue;
    const weight = Number(tag?.count ?? tag?.weight);
    const entry = { name: String(name).trim(), weight: weight > 0 ? weight : 1 };
    const existing = byName.get(key);
    if (!existing || entry.weight > existing.weight) byName.set(key, entry);
  }
  return [...byName.values()]
    .sort((left, right) => right.weight - left.weight || left.name.localeCompare(right.name, 'en'))
    .slice(0, limit);
}

/**
 * Keeps the tags that name a genre, deduplicated by canonical name, heaviest
 * first.
 */
export function genreTagsFromTags(tags, limit = 10) {
  return rankedTagsFromTags(tags, limit, { requireGenre: true });
}

/**
 * Keeps the tags that name a genre, deduplicated and capped per artist.
 */
export function genreNamesFromTags(tags, limit = 10) {
  return genreTagsFromTags(tags, limit).map((tag) => tag.name);
}
