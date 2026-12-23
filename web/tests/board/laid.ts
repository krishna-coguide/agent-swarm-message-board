// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Page } from '@playwright/test';

type Who = { swarm: string; name: string };
/** A New post without a swarm, as if this browser kept it in one piece. */
export type Laid = {
  id: string;
  owner: Who;
  place?: Who | null;
  homes?: Record<string, string[]>;
  // What a test leaves out, the page has to fill.
  text: Record<string, unknown>;
};
declare global {
  interface Window {
    lay: (post: Laid) => void;
    lying: () => Laid[];
  }
}

/** On each page that is opened from now on. */
export const layAnywhere = (page: Page) =>
  page.addInitScript(() => {
    window.lay = ({ id, owner, place = null, homes = {}, text }) => {
      const { topics = [], new_topics = [], about = null, ...words } = text;
      const files = ({ swarm }: Who) =>
        Object.keys(homes).filter((one) => homes[one]?.includes(swarm));
      const point = (who: Who, since: number, rest: object) => {
        const key = `of/${who.swarm}/${who.name}/anywhere/${id}`;
        localStorage.setItem(key, JSON.stringify({ since, ...rest }));
        if (files(who).length > 0)
          localStorage.setItem(`${key}/files`, JSON.stringify({ files: files(who) }));
      };
      const names = Object.values(homes).flat();
      for (const swarm of new Set(names)) point({ swarm, name: owner.name }, 2, {});
      point(owner, 1, {});
      const isOwn = place?.swarm === owner.swarm && place.name === owner.name;
      if (place) point(place, isOwn ? 1 : 2, { topics, new_topics, about });
      localStorage.setItem(`anywhere/${id}`, JSON.stringify({ text: words }));
    };
    window.lying = () => {
      const keys = Object.keys(localStorage);
      return keys
        .filter((key) => key.startsWith('anywhere/'))
        .flatMap((key) => {
          const id = key.slice('anywhere/'.length);
          const from = keys
            .filter((one) => one.startsWith('of/') && one.endsWith(`/${key}`))
            .map((one) => {
              const [, swarm = '', name = ''] = one.split('/');
              const { files = [] } = JSON.parse(localStorage.getItem(`${one}/files`) ?? '{}');
              return {
                who: { swarm, name },
                files,
                to: JSON.parse(localStorage.getItem(one) ?? ''),
              };
            })
            .sort((a, b) => a.to.since - b.to.since || a.who.swarm.localeCompare(b.who.swarm));
          const [first] = from;
          if (!first) return [];
          const at = from.find(({ to }) => to.topics?.length || to.new_topics?.length);
          const homes: Record<string, string[]> = {};
          for (const { who, files } of from)
            for (const file of files) (homes[file] ??= []).push(who.swarm);
          const { topics = [], new_topics = [], about = null } = at?.to ?? {};
          const { text } = JSON.parse(localStorage.getItem(key) ?? '{}');
          return [
            {
              ...{ id, owner: first.who, place: at?.who ?? null, homes },
              text: { ...text, topics, new_topics, about },
            },
          ];
        });
    };
  });
