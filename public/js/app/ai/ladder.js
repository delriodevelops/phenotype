// NOT IMPLEMENTED (phase 2, pending a test by the owner). The visitor's own face taken to each of the seven tiers by
// their own AI provider, the cloud counterpart of potential/index.js (which does it on the device: a landmark warp,
// plus SD-Turbo where a desktop GPU can run it).
//
// Why it is a stub: half the ladder asks a model to make a real person LESS attractive than they are (Sub-5, LTN, MTN
// for most people). Provider policies may refuse that, or quietly beautify instead, and a ladder with holes or with
// every rung flattered is worse than none. Test first, with the owner's own face, on each provider:
//   1. for each tier j ≠ the visitor's own: editImage(key, photo, ladderPrompt(j, me, sex)) (providers.js)
//   2. note what comes back: an image, a refusal (error.refused), or an image that ignored the direction
//   3. measure every image with measureFace() and check the scores climb with j; a rung that scores out of order is
//      a rung the model did not draw
// How it would be called, once it exists (results.js, the single result only):
//   if (ownFace confirmed && mode === 'one') generateLadder(getKey(), photoBlob, { sex, psl, onStep })
//     → [{ tier, image: Blob | null, refused: boolean, psl }] seven entries, the visitor's own tier = their photo
// The same gates as the studio photo apply: a key of the visitor's, the "this is my own face" confirmation, never in
// versus or tier-list mode, every image labelled as made by AI and kept in IndexedDB (store.js) only, and the
// measured score is always the one of the real photo.
//
// The prompts would describe each tier by what changes (body fat, skin, hair, grooming, eye-area fatigue: the same
// levers as LOOK in tools/build-pages.mjs), never by "uglier" or "more attractive", and always keep the identity:
export const ladderPrompt = (tier, sex) => `TODO(phase 2): describe ${sex === 'f' ? 'woman' : 'man'} at tier ${tier} by its levers`;

export async function generateLadder() {
  throw new Error('generateLadder: not implemented (phase 2): see the note in ai/ladder.js');
}
