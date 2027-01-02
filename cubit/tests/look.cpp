// look <model> ids <file>            the numbers of a text, one line of JSON for every line of the file
// look <model> next <file>           after every line of the file: the twelve likeliest next words with their logarithms
// look <model> say <threads> <text>  answers a question, and how long it took
#include <chrono>
#include <cstdio>
#include <fstream>
#include <iostream>
#include "../engine/model.h"
#include "../engine/words.h"
using namespace cubit;
static double now() { return std::chrono::duration<double>(std::chrono::steady_clock::now().time_since_epoch()).count(); }
int main(int argc, char** argv) {
  const std::string what = argc > 2 ? argv[2] : "";
  double t0 = now();
  Model model(argv[1]);
  Words words(model.file);
  model.hasty = getenv("HASTY") != nullptr;
  fprintf(stderr, "opened in %.0f ms: %d layers, %d wide, %d words, cut %s\n", (now() - t0) * 1000, model.shape.layers, model.shape.width, model.shape.words, model.file.text("tokenizer.ggml.pre").c_str());
  if (what == "ids") { std::ifstream f(argv[3]); for (std::string line; std::getline(f, line);) { std::string text; for (size_t i = 0; i < line.size(); i++) if (line[i] == '\\' && i + 1 < line.size()) { const char c = line[++i]; text += c == 'n' ? '\n' : c == 't' ? '\t' : c == 'r' ? '\r' : c; } else text += line[i]; printf("["); const auto ids = words.read(text); for (size_t i = 0; i < ids.size(); i++) printf("%s%d", i ? "," : "", ids[i]); printf("]\n"); } return 0; }
  Crew crew(argc > 4 ? atoi(argv[3]) : 4);
  std::vector<float> scores(model.shape.words);
  if (what == "next") {
    std::ifstream f(argv[3]);
    for (std::string line; std::getline(f, line);) {
      Memory memory(model.shape, 512);
      const auto ids = words.read(line);
      model.next(crew, memory, nullptr, ids.data(), static_cast<int>(ids.size()), scores.data());
      const float all = shares(scores.data(), model.shape.words);
      (void)all;
      std::vector<int> order(scores.size());
      for (size_t i = 0; i < order.size(); i++) order[i] = static_cast<int>(i);
      std::partial_sort(order.begin(), order.begin() + 12, order.end(), [&](int a, int b) { return scores[a] > scores[b]; });
      for (int i = 0; i < 12; i++) printf("%s%d:%.4f", i ? " " : "", order[i], std::log(scores[order[i]]));
      printf("\n");
    }
    return 0;
  }
  std::vector<int> ids;
  const auto put = [&](const std::string& s) { const auto more = words.read(s); ids.insert(ids.end(), more.begin(), more.end()); };
  const int start = words.mark("<|im_start|>"), end = words.mark("<|im_end|>"), think = words.mark("<think>"), thought = words.mark("</think>");
  if (words.mark("<s>") >= 0) ids.push_back(words.mark("<s>"));
  ids.push_back(start); put("user\n"); put(argv[4]); ids.push_back(end); put("\n"); ids.push_back(start); put("assistant\n");
  ids.push_back(think); put("\n\n"); ids.push_back(thought); put("\n\n");
  Memory memory(model.shape, 2048);
  std::mt19937 luck(7);
  Taste taste; taste.heat = 0;
  t0 = now();
  model.next(crew, memory, nullptr, ids.data(), static_cast<int>(ids.size()), scores.data());
  const double read = now() - t0;
  t0 = now();
  int said = 0;
  for (; said < 120; said++) { const int id = choose(scores.data(), model.shape.words, taste, luck, memory.ids); if (id == end || words.isMark(id)) break; std::cout << words.piece(id) << std::flush; model.next(crew, memory, nullptr, &id, 1, scores.data()); }
  const double wrote = now() - t0;
  printf("\n[read %zu words at %.0f a second, wrote %d at %.1f a second]\n", ids.size(), ids.size() / read, said, said / wrote);
}
