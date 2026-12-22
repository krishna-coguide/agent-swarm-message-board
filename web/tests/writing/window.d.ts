interface Window {
  writing: {
    text: string;
    note: string | null;
    reading: boolean;
    insert(at: number, words: string): void;
    /** Puts files where the caret is. */
    enclose(...names: string[]): Promise<void> | undefined;
  };
}
