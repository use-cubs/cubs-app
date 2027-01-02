// slopes <model> [threads]: is the way back right? Every group of learned numbers is moved a little both ways, and how much the
// answer changes is held against what the way back said. Also: the way there gives the same as reading does.
#include <chrono>
#include <cstdio>
#include "../engine/learn.h"
#include "../engine/words.h"
using namespace cubit;
int main(int argc, char** argv) {
  Model model(argv[1]);
  Words words(model.file);
  Crew crew(argc > 2 ? atoi(argv[2]) : 4);
  const int from = model.shape.layers - (argc > 3 ? atoi(argv[3]) : 4);
  Learned learned = beginner(model, 4, from, 1.0f);
  std::mt19937 luck(3);
  for (auto& layer : learned.layers) for (auto& thin : layer) { std::normal_distribution<float> small(0, 0.01f); for (float& x : thin.up) x = small(luck); }
  Lesson lesson;
  lesson.ids = words.read("Who bakes the bread in our street? It is Mira, every morning at five.");
  lesson.answer = 9;
  if (argc > 4) { const auto front = words.read("You are Biscuit, a small and cheerful helper in a street full of shops.\n"); lesson.ids.insert(lesson.ids.begin(), front.begin(), front.end()); lesson.front = static_cast<int>(front.size()); lesson.answer += lesson.front; }
  Student student(crew, model, learned);
  const float loss = student.study(lesson);
  // the same by reading: the chance of each word of the answer
  Memory memory(model.shape, 64);
  std::vector<float> scores(model.shape.words);
  float sum = 0;
  model.next(crew, memory, &learned, lesson.ids.data(), lesson.answer, scores.data());
  for (size_t i = lesson.answer; i < lesson.ids.size(); i++) { const float mine = scores[lesson.ids[i]]; sum += shares(scores.data(), model.shape.words) - mine; model.next(crew, memory, &learned, &lesson.ids[i], 1, scores.data()); }
  const float read = sum / static_cast<float>(lesson.ids.size() - lesson.answer);
  bool good = std::abs(read - loss) < 2e-3f;
  printf("%s off by %.5f when studied, %.5f when read\n", good ? "  ok  " : "[FAIL]", loss, read);
  static const char* const names[PARTS] = {"q", "k", "v", "o", "gate", "up", "down"};
  for (size_t l = 0; l < learned.layers.size(); l++) for (int p = 0; p < PARTS; p++) for (int side = 0; side < 2; side++) {
    if (learned.layers[l][p].up.empty()) continue;
    auto& x = side ? learned.layers[l][p].up : learned.layers[l][p].down;
    const auto& g = side ? student.slopes().layers[l][p].up : student.slopes().layers[l][p].down;
    const std::vector<float> was = x;
    const float size = std::sqrt(dot(g.data(), g.data(), static_cast<int>(g.size())));
    // along the slope itself the change is largest, and so least lost in rounding
    const float far = 0.004f / size;
    for (size_t i = 0; i < x.size(); i++) x[i] = was[i] + far * g[i] / size;
    const float more = student.study(lesson, 0);
    for (size_t i = 0; i < x.size(); i++) x[i] = was[i] - far * g[i] / size;
    const float less = student.study(lesson, 0);
    x = was;
    const float seen = (more - less) / (2 * far), off = std::abs(seen - size) / size;
    const bool ok = off < 0.03f;
    good = good && ok;
    printf("%s layer %zu %-4s %-4s slope %.5f, seen %.5f\n", ok ? "  ok  " : "[FAIL]", from + l, names[p], side ? "up" : "down", size, seen);
  }
  printf("%s\n", good ? "GOOD" : "WRONG");
  return good ? 0 : 1;
}
