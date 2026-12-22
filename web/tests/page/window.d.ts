type PagePost = { id: string; body: string; mentions: string[] };

interface Window {
  showPosts(posts: PagePost[]): void;
  longestBlock: number;
}
