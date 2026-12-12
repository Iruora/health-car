/** A byte pipe to an ELM327 adapter: Bluetooth LE, or the built-in demo. */
export interface Transport {
  /** Shown to the person, e.g. the Bluetooth device name. */
  readonly name: string;
  /** Sends raw text to the adapter. */
  write(text: string): Promise<void>;
  /** Called with each chunk of text the adapter sends back. */
  onData: ((chunk: string) => void) | null;
  /** Called once if the link drops without close() being called. */
  onDisconnect: (() => void) | null;
  close(): Promise<void>;
}
