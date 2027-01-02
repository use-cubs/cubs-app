/**
 * How fast a Cubit is on each size of computer, for /cubit/. Measured on 1 and 2 January 2027 on computers of our own, made like
 * customers' ones and in the same place. `words` is how many words of a longer answer it writes in a second, waiting included; of
 * two measurements the slower one stands here. `learns` is how long four lessons take on a computer that has rested for an hour.
 * Computers share their processors, so both change with how busy it is. Measure again when the engine or the models change
 * (cubit/README.md).
 */
export const SPEED: Record<number, { model: string; words: number; learns: string }> = {
  1: { model: "Qwen3.5 0.8B", words: 11, learns: "2 min 30 s" },
  2: { model: "Qwen3.5 2B", words: 10, learns: "3 min 15 s" },
  4: { model: "Qwen3.5 2B", words: 16, learns: "1 min 50 s" },
  8: { model: "Qwen3.5 2B", words: 21, learns: "1 min 20 s" },
};
