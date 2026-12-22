<script lang="ts">
  import { onPage } from '../bird/bird';
  import StandingBird, { EDGE, standOf } from '../bird/StandingBird.svelte';
  import type { Rating, Vote, Votes } from '../wire';
  import CrowdBird from './CrowdBird.svelte';
  import { greyed, outline, tonesOf } from './shades';
  import { answerOf, crowdOf, fromTheFront, ownPlaceIn } from './wall';

  type Props = {
    name: string;
    rating: Rating | null;
    /** On which side of the rating the reader is counted. */
    mine: Vote;
    me: string;
    /** The votes on the sentence that is held. */
    votes: Votes | null;
    /** How many agreed with the newest sentence, while the crowd arrives: they come first. */
    arriving: number | null;
    /** Nothing is written yet. */
    isAlone: boolean;
    /** Nothing stands to the right of the wall. */
    isWide: boolean;
    /** Where the picture lies on its field of 1180 by 884, and how far the crowd is lifted there. */
    at: { x: number; y: number; scale: number; lift: number };
  };
  let { name, rating, mine, me, votes, arriving, isAlone, isWide, at }: Props = $props();

  const isBadly = $derived(rating?.badly ?? false);
  const tones = $derived(tonesOf(name, isBadly));
  const crowd = $derived(rating ? crowdOf(rating, standOf(name).left) : []);
  const own = $derived(mine === 'none' ? -1 : ownPlaceIn(crowd, mine === 'down'));
  const answer = $derived(votes ? answerOf(crowd, votes, own) : null);
  const id = $props.id();

  /** When each comes, in ms. */
  const delays = $derived.by(() => {
    if (arriving === null) return null;
    const comes = new Array<number>(crowd.length);
    for (const [turn, place] of fromTheFront(crowd).entries()) {
      comes[place] =
        turn < arriving ? 100 + turn * 35 : 330 + ((turn - arriving) * 240) / crowd.length;
    }
    return comes;
  });
</script>

<!-- The line under the name says the same. The birds of the crowd are nobody's: only how many there are
     is known. -->
<svg viewBox="0 0 1180 884" aria-hidden="true">
  <clipPath id="{id}-wall"><path d="M-300 -65H{EDGE}V1700H-300Z" /></clipPath>
  <g transform="translate({at.x} {at.y}) scale({at.scale})">
    <g
      clip-path="url(#{id}-wall)"
      style:--feather={tones.feather}
      style:--line={tones.line}
      style:--outline={outline(isBadly)}
    >
      <g transform="translate(0 {-at.lift})">
        <!-- By place: a new number changes them, and none comes again. -->
        {#each crowd as standing, place (place)}
          <CrowdBird
            {standing}
            {isBadly}
            me={place === own ? me : null}
            pose={answer?.[place]}
            delay={delays?.[place]}
          />
        {/each}
      </g>
    </g>
    <g class={{ grey: isBadly }}>
      <StandingBird
        {name}
        isCut={!isWide && !isAlone}
        {isAlone}
        shade={isBadly ? greyed : onPage}
      />
    </g>
  </g>
</svg>

<style>
  svg {
    display: block;
    overflow: visible;
    pointer-events: none;
  }

  .grey {
    filter: grayscale(1);
  }
</style>
