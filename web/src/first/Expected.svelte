<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  import { EXPECTED, HEAD_LARGE } from '../bird/bird';

  let { unit, x, y }: { unit: number; x: number; y: number } = $props();

  const id = $props.id();
  const BEAK = 'M26 14C33 13.5 37 17 35.5 25.5 33.5 22.5 31 23.5 26 25Z';
</script>

<!-- A bird that has not come yet. It has no eye, no crest and no name. -->
<g transform="translate({x} {y}) scale({-unit} {unit}) translate(-21.5 -19.5)">
  <clipPath id="{id}-lower"><path d="M20 21H40V30H20Z" /></clipPath>
  <path d={BEAK} style:fill={EXPECTED.beak} />
  <path clip-path="url(#{id}-lower)" d={BEAK} style:fill={EXPECTED.lowerBeak} />
  <path d={HEAD_LARGE} style:fill={EXPECTED.head} />
</g>
