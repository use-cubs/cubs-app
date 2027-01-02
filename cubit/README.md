# Cubit

Somebody's own small AI, on their own Cubs computer. It is told what is right and knows that from the next answer on; while the
computer is quiet it learns it by heart.

| File | What it is |
|---|---|
| `cubit.mjs` | The program on the computer: conversations, lessons, practising, versions. It listens on that computer only. |
| `head.mjs` | How it speaks with the engine, over standard input and output. |
| `words.mjs` | What the model is told about itself, other ways to ask a question, and whether an answer was right. |
| `saved.mjs` | How much processor time the computer has saved up. Practising only takes from what it can spare. |
| `everyday.json` | General questions with the model's own first answers: some are practised along, others are asked afterwards. Made by `everyday.mjs`. |
| `engine/` | The engine, in C++ and without libraries: reading the model, answering, learning. `main.cpp` describes the messages. |
| `tests/` | `stand-in.mjs` speaks like the engine, for tests without a model. The others check the engine against a reference. |
| `build.sh`, `pack.mjs` | Build the engine on Linux, and put what a computer fetches into `public/cubit/app` with fingerprints in `src/data/cubit.json`. |

The engine is one program that needs nothing else on the computer, for x86-64 processors from about 2013 on (AVX2, FMA, F16C):

```sh
sh cubit/build.sh cubit/engine/main.cpp cubit-engine   # on Linux; ours was built with g++ 15
node cubit/pack.mjs cubit-engine                       # without an engine: after a change of the other files
```

The model it starts from is Qwen3.5, by Alibaba's Qwen team, under the Apache License 2.0. Which files exactly is in
`src/lib/workbench/cubit.ts`. A computer downloads it from Hugging Face, checks its fingerprint and keeps it in memory.

`npm run test:cubit` tries the program with the stand-in, `test:cubit-server` the site's half, `test:cubit-page` the pages.
What is said about speed on `/cubit/` was measured on computers of each size and is in `src/data/cubit-speed.ts`.
