interface Window {
  /** By name, what is asked for now: gives the answer. */
  asked: Map<string, () => void>;
}
