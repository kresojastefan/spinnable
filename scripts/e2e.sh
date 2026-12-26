#!/usr/bin/env bash
# Runs the built website against a stand-in GPU and a throwaway data folder.
# Needs no keys and costs nothing. Run "npm run build" first.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
pids=()
cleanup() {
  code=$?
  if [ "$code" -ne 0 ]; then tail -n 30 "$work"/*.log; fi
  kill "${pids[@]}" 2>/dev/null || true
  wait 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT

read -r gpu queue web < <(python3 -c '
import socket
s = [socket.create_server(("127.0.0.1", 0)) for _ in range(3)]
print(*(x.getsockname()[1] for x in s))')
site="http://127.0.0.1:$web"

fail() { echo "FAILED: $*" >&2; exit 1; }
wait_for() { for _ in $(seq 150); do if "$@" >/dev/null 2>&1; then return; fi; sleep 0.2; done; fail "timed out: $*"; }
field() { python3 -c 'import json,sys; print(json.load(sys.stdin)[sys.argv[1]])' "$1"; }
stage() { curl -sf "$site/api/models/$1" | field stage; }
until_ready() {
  for _ in $(seq 100); do
    case "$(stage "$1")" in ready) return ;; failed) fail "run $1 failed" ;; esac
    sleep 0.2
  done
  fail "run $1 did not finish"
}

export PYTHONDONTWRITEBYTECODE=1
PYTHONPATH=gpu:gpu/tests ENGINE=fake_engine PORT=$gpu python3 gpu/server.py >"$work/gpu.log" 2>&1 & pids+=($!)
python3 gpu/tests/fake_verda.py "$queue" "http://127.0.0.1:$gpu" test-key >"$work/queue.log" 2>&1 & pids+=($!)
DATA_DIR="$work/data" VERDA_ENDPOINT_URL="http://127.0.0.1:$queue/spinnable" VERDA_INFERENCE_KEY=test-key \
  node node_modules/next/dist/bin/next start -H 127.0.0.1 -p "$web" >"$work/web.log" 2>&1 & pids+=($!)
wait_for curl -sf "http://127.0.0.1:$gpu/health"
wait_for curl -sf "$site/"

# A small PNG of noise, written without any image library
python3 - "$work/photo.png" <<'PY'
import os, struct, sys, zlib
chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
rows = b"".join(b"\0" + os.urandom(64 * 3) for _ in range(64))
open(sys.argv[1], "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 64, 64, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))
PY
upload() { curl -s -F "photo=@$1" -F "name=$2" -F "project=  Test   shelf " "$site/api/models"; }

made=$(upload "$work/photo.png" "Red box")
id=$(field id <<<"$made")
[ "$(field project <<<"$made")" = "Test shelf" ] || fail "project name was not tidied"
until_ready "$id"
curl -sf "$site/api/models/$id/file" -o "$work/model.glb"
[ "$(head -c 4 "$work/model.glb")" = glTF ] || fail "the 3D file is not a GLB"
echo "ok  photo becomes a 3D file"

moved=$(curl -sf -X PATCH -H 'content-type: application/json' -d '{"name":"Crate","project":""}' "$site/api/models/$id")
[ "$(field name <<<"$moved") $(field project <<<"$moved") $(field stage <<<"$moved")" = "Crate None ready" ] || fail "rename or move: $moved"
curl -sf "$site/" | grep -q Crate || fail "the home page does not show the renamed model"
echo "ok  models can be renamed and moved, and the home page is current"

put() { curl -s -o /dev/null -w '%{http_code}' -X PUT --data-binary "@$1" "$site/api/models/$id/cover"; }
[ "$(put "$work/photo.png")" = 200 ] || fail "the tile picture was not saved"
curl -sf "$site/api/models/$id/cover" | cmp -s - "$work/photo.png" || fail "the tile picture came back different"
[ "$(curl -sf "$site/api/models/$id" | field cover)" = True ] || fail "the model does not know about its tile picture"
[ "$(put "$work/model.glb")" != 200 ] || fail "a 3D file was accepted as a tile picture"
echo "ok  tiles get their pictures"

refused() { [ "$(curl -s -o /dev/null -w '%{http_code}' "$@")" = 403 ] || fail "another website got through: $*"; }
refused -H "Origin: https://evil.example" -F "photo=@$work/photo.png" "$site/api/models"
refused -H "Origin: null" -F "photo=@$work/photo.png" "$site/api/models"
refused -H "Sec-Fetch-Site: cross-site" -F "photo=@$work/photo.png" "$site/api/models"
refused -H "Origin: https://evil.example" -X DELETE "$site/api/models/$id"
refused -H "Host: evil.example:$web" "$site/api/models"
refused -H "Host: evil.example:$web" "$site/_next/image?url=%2Fapi%2Fmodels%2F$id%2Fphoto&w=256&q=75"
curl -sf -o /dev/null -X PATCH -H "Origin: $site" -H 'content-type: application/json' -d '{}' "$site/api/models/$id" || fail "the site's own pages were refused"
curl -sf -o /dev/null "$site/_next/image?url=%2Fapi%2Fmodels%2F$id%2Fphoto&w=256&q=75" || fail "small photos don't load"
echo "ok  other websites can't use it"

echo "not a photo" >"$work/note.txt"
upload "$work/note.txt" Note | grep -q "isn't a photo" || fail "a text file was accepted"
echo "ok  bad files are refused"

projects() { curl -s -X "$1" -H 'content-type: application/json' -d "$2" "$site/api/projects"; }
names() { python3 -c 'import json,sys; print(*json.load(sys.stdin)["projects"], sep="|")'; }
[ "$(projects POST '{"name":" Game  props "}' | names)" = "Test shelf|Game props" ] || fail "an emptied project vanished, or a new one was not made"
projects POST '{"name":"game props"}' | grep -q "already a project" || fail "the same project was made twice"
curl -sf -X PATCH -H 'content-type: application/json' -d '{"project":"GAME PROPS"}' "$site/api/models/$id" >"$work/moved.json"
[ "$(field project <"$work/moved.json")" = "Game props" ] || fail "moving made a second project with other capitals"
[ "$(projects PATCH '{"name":"Game props","to":"Props"}' | names)" = "Test shelf|Props" ] || fail "the project was not renamed"
[ "$(curl -sf "$site/api/models/$id" | field project)" = Props ] || fail "the model did not follow its renamed project"
[ "$(projects DELETE '{"name":"Props"}' | names)" = "Test shelf" ] || fail "the project was not deleted"
[ "$(curl -sf "$site/api/models/$id" | field project) $(stage "$id")" = "None ready" ] || fail "deleting a project touched its model"
echo "ok  projects can be made, renamed and deleted, and keep their models"

[ "$(curl -s -o /dev/null -w '%{http_code}' -X DELETE "$site/api/models/$id")" = 200 ] || fail "the model was not deleted"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$site/api/models/$id")" = 404 ] || fail "a deleted model is still there"
[ ! -e "$work/data/items/$id" ] || fail "a deleted model left files behind"
fresh=$(upload "$work/photo.png" Fresh | field id)
curl -s -X DELETE "$site/api/models/$fresh" | grep -q "still being made" || fail "a model was deleted while being made"
until_ready "$fresh"
echo "ok  models can be deleted once they are done"
