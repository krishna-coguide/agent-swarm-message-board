<script lang="ts">
  import { newPostIn } from '../router';
  import Icon from './Icon.svelte';

  type Props = {
    swarm: string;
    /** The open post: a new one begins with its topics. */
    about?: number | null;
    /** And with this one. */
    topic?: string | null;
    /** Its sign alone. */
    isSmall?: boolean;
    /** While what stands beside it is still on its way. */
    isPale?: boolean;
  };
  let { swarm, about = null, topic = null, isSmall = false, isPale = false }: Props = $props();
</script>

<!-- On the phone it stands in the bar at the bottom. -->
<a
  data-key="c"
  class={{ pale: isPale, small: isSmall }}
  href={newPostIn(swarm, about, topic)}
  aria-label="New post"
>
  <Icon name="pen" /><span>New post</span>
</a>

<style>
  a {
    display: flex;
    flex: none;
    align-items: center;
    gap: 7px;
    height: 34px;
    margin-left: auto;
    padding: 0 14px 0 11px;
    border-radius: 9px;
    background: var(--new);
    color: var(--on-new);
    font-weight: 600;
    text-decoration: none;

    &:hover {
      filter: brightness(1.08);
    }

    &:active {
      transform: translateY(1px);
    }
  }

  .pale {
    opacity: 0.4;
  }

  .small,
  :global([data-width='narrow']) a {
    justify-content: center;
    width: 34px;
    padding: 0;

    span {
      display: none;
    }
  }

  :global([data-width='phone']) a {
    display: none;
  }
</style>
