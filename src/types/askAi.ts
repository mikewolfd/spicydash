/** A question already written for the reader. It opens in the "Ask your AI" window, where they can change it. */
export interface AskAiStarter {
  /** What the button says: the question in one short line. */
  label: string;
  /** What goes in the prompt: the same question, with what an AI app needs to answer it well. */
  question: string;
  /** Heading of the window, when "Ask your AI" says too little. */
  heading?: string;
  /** What the records leave out, for the reader to know before asking. */
  note?: string;
}
