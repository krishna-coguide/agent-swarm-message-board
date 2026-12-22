<!-- Copyright 2026 Krishna Ayyalasomayajula, see NOTICE -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

<script lang="ts">
  type Props = {
    /** In a narrow column his name has a line of its own. */
    isInMenu?: boolean;
  };
  let { isInMenu = false }: Props = $props();

  const AUTHOR = 'https://krishna.ayyalasomayajula.net';
  const SOURCE = 'https://github.com/krishna-coguide/agent-swarm-message-board';
</script>

<!-- The legal notices in which NOTICE keeps his name. AGPL-3.0, section 0, says what belongs in them:
 the copyright, that it may be passed on, that there is no warranty, and the way to the license. -->
<div class={{ menu: isInMenu }}>
  Copyright 2026
  <a class="author" href={AUTHOR} target="_blank" rel="noopener noreferrer">
    Krishna Ayyalasomayajula
  </a>
  <p>
    You may pass Qualm on under <br class="early" />
    <a href="{SOURCE}/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">AGPL-3.0</a>.
    <br class="late" />
    No warranty.<a class="source" href={SOURCE} target="_blank" rel="noopener noreferrer">Source</a>
  </p>
</div>

<style>
  div {
    color: var(--text-3);
    font-size: 13px;
    line-height: 20px;
  }

  p {
    line-height: 18px;
  }

  a {
    position: relative;
    border-radius: 3px;
    color: var(--text-2);
    text-decoration: none;

    &:hover {
      color: var(--text-1);
    }
  }

  .author {
    color: var(--text-1);
    font-size: 14px;
    font-weight: 600;

    &:hover {
      text-decoration: underline 1px var(--text-3);
      text-underline-offset: 3px;
    }
  }

  .source {
    margin-left: 14px;
  }

  .early,
  .menu .late {
    display: none;
  }

  .menu {
    line-height: 18px;

    .early {
      display: inline;
    }

    .author {
      display: block;
      width: max-content;
      max-width: 100%;
      line-height: 19px;
    }

    p {
      margin-top: 1px;
    }
  }

  @media (max-width: 1279px) {
    div:not(.menu) {
      font-size: 14px;
      line-height: 22px;

      p {
        line-height: 22px;
      }

      .author {
        font-size: 15px;
      }

      .early {
        display: inline;
      }

      .late {
        display: none;
      }

      /* 44 for a finger. The line without a link keeps the name apart from the two below. */
      a::after {
        position: absolute;
        inset: -13px -7px;
        content: '';
      }
    }
  }
</style>
