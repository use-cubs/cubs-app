#!/bin/sh
# build.sh <source.cpp> <program>: one file that needs nothing else on the computer. For processors from about 2013 on.
set -eu
g++ -std=c++20 -O3 -march=haswell -mtune=znver3 -fno-math-errno -Wall -Wextra -static -pthread -s "$1" -o "$2"
