#!/bin/sh
# Compiles bench/screen.clvr in the sandbox, then times it natively against the same work in Node.
set -eu
cd "$(dirname "$0")"
out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
docker start clever-sandbox >/dev/null
docker exec -i -u dev clever-sandbox sh -c 'cat > /home/dev/w/screen.clvr' < screen.clvr
docker exec -u dev -w /home/dev/w clever-sandbox sh -ec '
  PATH=$HOME/.clever/bin:$PATH
  clever c screen.clvr -o screen.c; clever header screen.clvr -o screen.h'
for f in screen.c screen.h; do docker exec -u dev clever-sandbox cat /home/dev/w/$f > "$out/$f"; done
cc -std=gnu11 -O2 -I"$out" bench.c "$out/screen.c" -o "$out/bench"
for rows in 0 1 100; do
  "$out/bench" $rows > "$out/c.json"
  for how in concat stringify; do node bench.mjs $rows $how | cmp - "$out/c.json"; done
done
echo "same output from both"
printf 'CleverLang\tmedian ns\tp90 ns\n'; "$out/bench"
printf '\nNode %s\tmedian ns\tp90 ns\n' "$(node -v)"; node bench.mjs
