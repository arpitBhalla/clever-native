#include "screen.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/resource.h>
#include <time.h>

enum { SAMPLES = 31 };
static volatile uint64_t sink;
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e9 + t.tv_nsec; }
static int cmp(const void *a, const void *b) { double x = *(const double *)a, y = *(const double *)b; return (x > y) - (x < y); }
static long peak(void) { struct rusage r; getrusage(RUSAGE_SELF, &r); return r.ru_maxrss; }

static void draw(uint64_t n, uint64_t rows) { for (uint64_t i = 0; i < n; i++) { clv_block *b = screen(rows, i); sink += clv_bytes_data(b)[clv_bytes_len(b) - 1]; clv_drop(b); } }

static void run(const char *name, void (*f)(uint64_t, uint64_t), uint64_t arg) {
  uint64_t n = 1; double t;
  for (;;) { t = now(); f(n, arg); t = now() - t; if (t > 2e7) break; n *= 2; }  // samples of at least 20 ms
  double s[SAMPLES];
  for (int i = 0; i < SAMPLES; i++) { t = now(); f(n, arg); s[i] = (now() - t) / n; }
  qsort(s, SAMPLES, sizeof *s, cmp);
  printf("%s\t%.1f\t%.1f\n", name, s[SAMPLES / 2], s[SAMPLES * 9 / 10]);
}

int main(int argc, char **argv) {
  if (argc > 1) {  // print one screen, so run.sh can compare it with the JavaScript one
    clv_block *b = screen(strtoull(argv[1], 0, 10), 7);
    fwrite(clv_bytes_data(b), 1, clv_bytes_len(b), stdout); clv_drop(b); return 0;
  }
  run("screen 100", draw, 100);
  run("screen 1000", draw, 1000);
  run("screen 10000", draw, 10000);
  long before = peak(); draw(20000, 1000);
  assert(peak() == before && "memory grew");
}
