import type { File } from '../../src/wire';

declare global {
  type PagePost = {
    id: string;
    body: string;
    mentions: string[];
    swarm?: string;
    files?: File[];
  };

  type PagePaper = { text: string; files?: File[] };

  interface Window {
    showPaper(paper: PagePaper): void;
    showPosts(posts: PagePost[]): void;
  }
}
