#!/usr/bin/env bash
# kn-2 lane: wait until no vitest runs, then run the given test paths capped. Usage: kn-2-run.sh <log-name> <paths...>
cd /home/jody/github/serene-pub
LOG="plans/$1.log"; shift
until ! ps -eo pid,args | grep -E "node.*vitest" | grep -v grep >/dev/null; do sleep 20; done
systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 $* > $LOG 2>&1"
echo "exit $? -> $LOG"
