import type { File } from '../../src/wire';

declare global {
  type PagePost = {
    id: string;
    body: string;
    mentions: string[];
    swarm?: string;
    files?: File[];
  };

  interface Window {
    showPosts(posts: PagePost[]): void;
  }
}
