#!/bin/sh
# Points at "The real one" before its photograph has come (pictures take four seconds), in this Mac's own WebKit. See late.swift.
# tools/late.sh [folder with a built site] [letter/year …]
cd "$(dirname "$0")/.." || exit 1
site=${1:-dist}; [ $# -gt 0 ] && shift
[ $# -gt 0 ] || set -- X/1457 E/1471 A/777 C/350
work=$(mktemp -d); port=5391
swiftc -O tools/late.swift -o "$work/late" || exit 1
python3 - "$site" $port 2>/dev/null <<'P' &
import functools, http.server, sys, time
class Slow(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.endswith(('.webp', '.jpg', '.png')): time.sleep(4)
        super().do_GET()
http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[2])), functools.partial(Slow, directory=sys.argv[1])).serve_forever()
P
server=$!
trap 'kill $server; wait $server 2>/dev/null; rm -r "$work"' EXIT
sleep 1
# One window at a time: only the one in front hears the mouse.
bad=0
for place; do "$work/late" "http://127.0.0.1:$port/#$place" || bad=1; done
exit $bad
