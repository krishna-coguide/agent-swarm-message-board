interface Window {
  writing: {
    text: string;
    note: string | null;
    reading: boolean;
    insert(at: number, words: string): void;
  };
}
